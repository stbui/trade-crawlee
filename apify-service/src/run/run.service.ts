/**
 * Run 领域服务
 *
 * 职责：运行记录 CRUD / Actor 执行 / 日志管理 / 日志流
 */

import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, asc, sql, count, sum, like } from 'drizzle-orm';
import { ScraperService } from '../scraper/scraper.service';
import type { ScraperConfig } from '../scraper/scraper.dtos';
import type { ChildProcess } from 'child_process';
import * as jwt from 'jsonwebtoken';

import {
  apifyRunTable,
  apifyRunLogTable,
  apifyActorTable,
  apifyTaskTable,
  apifyDatasetTable,
  apifyDatasetItemTable,
  apifyKvStoreTable,
  apifyRequestQueueTable,
  apifyRequestQueueItemTable,
  apifyCrawlerTable,
} from '../database/schema';
import { LogBus, logBusInstance } from '../common/logbus';
import { uid, now, safeJson } from '../common/utils';
import { DatasetService } from '../datasets/datasets.service';
import { KvStoreService } from '../kv-stores/kv-stores.service';
import { RequestQueueService } from '../request-queues/request-queues.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { WebhookService } from '../webhook/webhook.service';
import { generatePackageJson } from '../workspace/package-gen';
import { CrawlService } from '../crawl/crawl.service';
import { FrontierService } from '../crawl/frontier.service';
import { parseSiteConfig } from '../crawl/site-config';
import { parseCategoryRules } from '../crawl/category';
import { crawlerToSiteHttpTemplate } from '../crawl/crawler-migration';
import { CrawlerService } from '../crawler/crawler.service';
import { ParseService } from '../parse/parse.service';
import { QualityService } from '../quality/quality.service';
import { RunScheduler, priorityOfTrigger } from './run-scheduler';

// ==================== 类型定义 ====================

export interface AuthUser {
  userId: string;
  role: string;
  username?: string;
}

export interface UserFilter {
  userId: string;
  role: string;
}

export interface RunResult {
  id: string;
  actorId: string;
  crawlerId?: string;
  actorName?: string;
  actorIcon?: string;
  runNumber: number;
  status: string;
  statusMessage?: string;
  triggerType: string;
  input: any;
  output: any;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  runTimeSecs: number;
  memoryMb: number;
  itemsCount: number;
  requestsCount: number;
  retryCount: number;
  datasetId: string;
  kvStoreId: string;
  requestQueueId: string;
  error: string;
  userId: string;
  configSnapshot: any;
  createdAt: string;
}

export interface StatsResult {
  totalActors: number;
  activeActors: number;
  pausedActors: number;
  totalRuns: number;
  todayRuns: number;
  succeededRuns: number;
  failedRuns: number;
  runningRuns: number;
  successRate: number;
  avgDurationMs: number;
  totalDatasets: number;
  totalDatasetItems: number;
  totalKvStores: number;
  totalRequestQueues: number;
  pendingRequests: number;
  totalProxies: number;
  activeProxies: number;
  totalSchedules: number;
  activeSchedules: number;
  totalWebhooks: number;
  schedulerRunning: boolean;
}

// ==================== 权限过滤 ====================

function runOwnerFilter(uf?: UserFilter) {
  if (!uf || uf.role === 'admin') return undefined;
  return eq(apifyRunTable.user_id, uf.userId);
}

@Injectable()
export class RunService {
  private readonly logger = new Logger(RunService.name);

  /** 并发控制器：按 actorId 限制最大同时运行数 */
  /** 运行调度器（QueuePort 内存实现：并发槽位 + 优先级 FIFO 排队，预留 Redis 替换） */
  private readonly scheduler = new RunScheduler(3);

  /** 子进程注册表：runId → 子进程（abort/超时 kill 用） */
  private readonly childProcesses = new Map<
    string,
    { child: ChildProcess; killTimer?: NodeJS.Timeout }
  >();

  /** 进程内采集模式的中止控制器：runId → AbortController */
  private readonly abortControllers = new Map<string, AbortController>();

  constructor(
    private readonly db: DatabaseService,
    private readonly datasetService: DatasetService,
    private readonly kvStoreService: KvStoreService,
    private readonly requestQueueService: RequestQueueService,
    private readonly workspaceService: WorkspaceService,
    private readonly scraperService: ScraperService,
    private readonly webhookService: WebhookService,
    private readonly crawlService: CrawlService,
    private readonly frontierService: FrontierService,
    private readonly parseService: ParseService,
    private readonly crawlerService: CrawlerService,
    private readonly qualityService: QualityService,
  ) {}

  /** 获取并发执行槽位（委托调度器：空位直接占用，满则按优先级 FIFO 排队） */
  private async acquireConcurrencySlot(actorId: string, priority = 0): Promise<void> {
    await this.scheduler.acquire(actorId, priority);
  }

  /** 释放并发执行槽位（有等待者则直接移交） */
  private releaseConcurrencySlot(actorId: string): void {
    this.scheduler.release(actorId);
  }

  // ==================== CRUD ====================

  async getRunList(filter?: {
    actorId?: string;
    crawlerId?: string;
    status?: string;
    triggerType?: string;
    offset?: number;
    limit?: number;
    days?: number;
    userFilter?: UserFilter;
  }): Promise<RunResult[]> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    const ownerFilter = runOwnerFilter(filter?.userFilter);
    if (ownerFilter) conditions.push(ownerFilter);
    if (filter?.actorId)
      conditions.push(eq(apifyRunTable.actor_id, filter.actorId));
    if (filter?.crawlerId)
      conditions.push(eq(apifyRunTable.crawler_id, filter.crawlerId));
    if (filter?.status)
      conditions.push(eq(apifyRunTable.status, filter.status));
    if (filter?.triggerType)
      conditions.push(eq(apifyRunTable.trigger_type, filter.triggerType));
    if (filter?.days && filter.days > 0) {
      const cutoff = new Date(
        Date.now() - filter.days * 86400000,
      ).toISOString();
      conditions.push(sql`${apifyRunTable.created_at} >= ${cutoff}`);
    }

    const rows = await drizzle
      .select({
        run: apifyRunTable,
        actorName: apifyActorTable.name,
        actorIcon: apifyActorTable.icon,
        crawlerName: apifyCrawlerTable.name,
      })
      .from(apifyRunTable)
      .leftJoin(apifyActorTable, eq(apifyRunTable.actor_id, apifyActorTable.id))
      .leftJoin(apifyCrawlerTable, eq(apifyRunTable.crawler_id, apifyCrawlerTable.id))
      .where(and(...conditions))
      .orderBy(desc(apifyRunTable.created_at))
      // 默认 500：前端 runs 列表客户端分页依赖完整数据集（total 由 getRunCount 提供）
      .limit(filter?.limit ?? 500)
      .offset(filter?.offset ?? 0)
      .execute();

    return rows.map((r) =>
      this.mapRun(r.run, {
        name: r.actorName ?? r.crawlerName ?? undefined,
        icon: r.actorIcon ?? undefined,
      }),
    );
  }

  async getRunById(
    id: string,
    userFilter?: UserFilter,
  ): Promise<RunResult | null> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyRunTable.id, id)];
    const ownerFilter = runOwnerFilter(userFilter);
    if (ownerFilter) conditions.push(ownerFilter);
    const rows = await drizzle
      .select({
        run: apifyRunTable,
        actorName: apifyActorTable.name,
        actorIcon: apifyActorTable.icon,
        crawlerName: apifyCrawlerTable.name,
      })
      .from(apifyRunTable)
      .leftJoin(apifyActorTable, eq(apifyRunTable.actor_id, apifyActorTable.id))
      .leftJoin(apifyCrawlerTable, eq(apifyRunTable.crawler_id, apifyCrawlerTable.id))
      .where(and(...conditions))
      .execute();
    return rows[0]
      ? this.mapRun(rows[0].run, {
          name: rows[0].actorName ?? rows[0].crawlerName ?? undefined,
          icon: rows[0].actorIcon ?? undefined,
        })
      : null;
  }

  /** 补充运行关联存储信息（Dataset / KV / RequestQueue） */
  async enrichRunStorage(run: RunResult): Promise<Record<string, unknown>> {
    const storage: Record<string, unknown> = {};
    if (run.datasetId) {
      const [itemCount, stats] = await Promise.all([
        this.datasetService.getDatasetItemCount(run.datasetId).catch(() => 0),
        this.datasetService.getDatasetStats(run.datasetId).catch(() => null),
      ]);
      storage.datasetItemCount = itemCount;
      storage.datasetStorageBytes = stats?.storageBytes ?? 0;
      storage.datasetReads = stats?.readCount ?? 0;
      storage.datasetWrites = stats?.writeCount ?? 0;
      storage.datasetCreatedAt = stats?.createdAt ?? run.createdAt;
    }
    if (run.kvStoreId) {
      // crawler run 的 KV 挂在 crawlerId 上（actor_id 为空），取数需兜底
      const kvOwnerId = run.actorId || run.crawlerId || '';
      const kvItems = await this.kvStoreService
        .getKvStoreList(kvOwnerId)
        .catch(() => []);
      const runKvKeys = kvItems.filter(
        (k: any) =>
          k.storeId === run.kvStoreId || k.storeId === `kv_run_${run.id}`,
      );
      storage.kvStoreKeyCount = runKvKeys.length;
      storage.kvStoreKeys = runKvKeys.map((k: any) => ({
        key: k.key,
        contentType: k.contentType,
      }));
    }
    if (run.requestQueueId) {
      const [pending, handled, failed] = await Promise.all([
        this.requestQueueService
          .getCount(run.requestQueueId, 'pending')
          .catch(() => 0),
        this.requestQueueService
          .getCount(run.requestQueueId, 'handled')
          .catch(() => 0),
        this.requestQueueService
          .getCount(run.requestQueueId, 'failed')
          .catch(() => 0),
      ]);
      storage.requestQueuePending = pending;
      storage.requestQueueHandled = handled;
      storage.requestQueueFailed = failed;
      storage.requestQueueTotal = pending + handled + failed;
    }
    return storage;
  }

  /**
   * 中止运行：kill 子进程（若有）+ 落库 aborted 状态 + 同步 actor 状态
   *
   * 幂等：非 running/pending 状态直接跳过，避免重复处理。
   * finishRun 的 "aborted 优先" 保护依赖这里先落库 aborted，
   * 这样晚到的子进程退出回调不会把状态覆盖回 succeeded/failed/timeout。
   */
  private async markAborted(
    runId: string,
    reason: string,
    userFilter?: UserFilter,
  ): Promise<void> {
    const drizzle = await this.db.getDb();
    const run = await this.getRunById(runId, userFilter);
    if (!run || (run.status !== 'running' && run.status !== 'pending')) return;

    // 1. 终止子进程（脚本型 Actor）或进程内采集（scraper 型 Actor）
    this.killRunProcess(runId);
    this.abortControllers.get(runId)?.abort();

    // 2. 落库 aborted 状态
    const ts = now();
    await drizzle
      .update(apifyRunTable)
      .set({ status: 'aborted', finished_at: ts, error: reason })
      .where(eq(apifyRunTable.id, runId))
      .execute();

    // 3. 同步 actor / crawler 状态（finishRun 的 aborted 优先保护依赖它不被覆盖）
    const rows = await drizzle
      .select({ actorId: apifyRunTable.actor_id, crawlerId: apifyRunTable.crawler_id })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.id, runId))
      .limit(1)
      .execute();
    if (rows[0]?.actorId) {
      await drizzle
        .update(apifyActorTable)
        .set({ last_run_status: 'aborted', updated_at: ts })
        .where(eq(apifyActorTable.id, rows[0].actorId))
        .execute();
    }
    if (rows[0]?.crawlerId) {
      await drizzle
        .update(apifyCrawlerTable)
        .set({ last_run_status: 'aborted', updated_at: ts })
        .where(eq(apifyCrawlerTable.id, rows[0].crawlerId))
        .execute();
    }

    // 4. 推送状态 + 日志
    try {
      logBusInstance.publishStatus(runId, 'aborted', { error: reason });
      await this.appendRunLogInternal(runId, 'warn', `执行已被中止（${reason}）`);
    } catch {
      this.logger.warn(`LogBus 推送中止状态失败: runId=${runId}`);
    }
  }

  /**
   * 终止子进程（含进程组，可连孙进程一起杀）
   *
   * 子进程以 detached 方式 spawn，成为独立进程组组长；
   * SIGTERM 后给 3s 宽限，仍未退出则 SIGKILL 强杀。
   */
  private killRunProcess(runId: string): boolean {
    const entry = this.childProcesses.get(runId);
    if (!entry || entry.child.pid === undefined) return false;
    const pid = entry.child.pid;
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      entry.child.kill('SIGTERM'); // 兜底：单进程
    }
    entry.killTimer = setTimeout(() => {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        // ESRCH：进程已退出，忽略
      }
    }, 3000);
    return true;
  }

  async abortRun(
    id: string,
    userFilter?: UserFilter,
  ): Promise<RunResult | null> {
    await this.markAborted(id, 'Aborted by user', userFilter);
    return this.getRunById(id, userFilter);
  }

  /** 更新运行状态消息（官方 PUT /v2/actor-runs/{runId}，Actor.setStatusMessage 调用） */
  async updateStatusMessage(
    runId: string,
    statusMessage: string,
    userFilter?: UserFilter,
  ): Promise<RunResult | null> {
    const drizzle = await this.db.getDb();
    await drizzle
      .update(apifyRunTable)
      .set({ status_message: statusMessage, updated_at: now() })
      .where(eq(apifyRunTable.id, runId))
      .execute();
    return this.getRunById(runId, userFilter);
  }

  async deleteRun(id: string, userFilter?: UserFilter): Promise<boolean> {
    const drizzle = await this.db.getDb();
    if (userFilter) {
      const run = await this.getRunById(id, userFilter);
      if (!run) return false;
    }

    // 取该运行的存储关联（per-run 模型下这些存储只属于本次运行）
    const rows = await drizzle
      .select({
        actorId: apifyRunTable.actor_id,
        datasetId: apifyRunTable.dataset_id,
        kvStoreId: apifyRunTable.kv_store_id,
        requestQueueId: apifyRunTable.request_queue_id,
      })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.id, id))
      .limit(1)
      .execute();
    const r = rows[0];

    // 1. 级联删除关联的运行日志
    await drizzle
      .delete(apifyRunLogTable)
      .where(eq(apifyRunLogTable.run_id, id))
      .execute();

    // 2. 级联删除该运行的数据集（先校验归属，防误删存量共享数据集）
    if (r?.datasetId) {
      const dsRows = await drizzle
        .select({ runId: apifyDatasetTable.run_id })
        .from(apifyDatasetTable)
        .where(eq(apifyDatasetTable.id, r.datasetId))
        .limit(1)
        .execute();
      if (dsRows[0]?.runId === id) {
        await drizzle
          .delete(apifyDatasetItemTable)
          .where(eq(apifyDatasetItemTable.dataset_id, r.datasetId))
          .execute();
        await drizzle
          .delete(apifyDatasetTable)
          .where(eq(apifyDatasetTable.id, r.datasetId))
          .execute();
      }
    }

    // 3. 级联删除该运行的 KV store（kv_run_<runId> + SDK 命名 store kv_run_<runId>_*）
    if (r?.kvStoreId) {
      await drizzle
        .delete(apifyKvStoreTable)
        .where(eq(apifyKvStoreTable.id, r.kvStoreId))
        .execute();
    }
    await drizzle
      .delete(apifyKvStoreTable)
      .where(like(apifyKvStoreTable.id, `kv_run_${id}_%`))
      .execute();
    // 防御性清理历史遗留的 checkpoint store（run_state_<runId>，当前无写入方）
    await drizzle
      .delete(apifyKvStoreTable)
      .where(eq(apifyKvStoreTable.id, `run_state_${id}`))
      .execute();

    // 4. 级联删除该运行的请求队列（默认队列 + SDK 命名队列 queue_run_<runId>_*）
    if (r?.requestQueueId) {
      await drizzle
        .delete(apifyRequestQueueItemTable)
        .where(eq(apifyRequestQueueItemTable.queue_id, r.requestQueueId))
        .execute();
      await drizzle
        .delete(apifyRequestQueueTable)
        .where(eq(apifyRequestQueueTable.id, r.requestQueueId))
        .execute();
    }
    const queuePrefix = `queue_run_${id}_%`;
    await drizzle
      .delete(apifyRequestQueueItemTable)
      .where(like(apifyRequestQueueItemTable.queue_id, queuePrefix))
      .execute();
    await drizzle
      .delete(apifyRequestQueueTable)
      .where(like(apifyRequestQueueTable.id, queuePrefix))
      .execute();

    // 5. 删除运行记录
    await drizzle
      .delete(apifyRunTable)
      .where(eq(apifyRunTable.id, id))
      .execute();

    // 6. 同步回减 Actor 总运行数计数器（列表展示以实时聚合为准，此处保持计数器不漂移）
    if (r?.actorId) {
      await drizzle
        .update(apifyActorTable)
        .set({ total_runs: sql`MAX(0, total_runs - 1)`, updated_at: now() })
        .where(eq(apifyActorTable.id, r.actorId))
        .execute();
    }

    return true;
  }

  async getRunCount(filter?: {
    actorId?: string;
    crawlerId?: string;
    status?: string;
    days?: number;
    userFilter?: UserFilter;
  }): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    const ownerFilter = runOwnerFilter(filter?.userFilter);
    if (ownerFilter) conditions.push(ownerFilter);
    if (filter?.actorId)
      conditions.push(eq(apifyRunTable.actor_id, filter.actorId));
    if (filter?.crawlerId)
      conditions.push(eq(apifyRunTable.crawler_id, filter.crawlerId));
    if (filter?.status)
      conditions.push(eq(apifyRunTable.status, filter.status));
    if (filter?.days && filter.days > 0) {
      const cutoff = new Date(
        Date.now() - filter.days * 86400000,
      ).toISOString();
      conditions.push(sql`${apifyRunTable.created_at} >= ${cutoff}`);
    }

    const result = await drizzle
      .select({ count: count() })
      .from(apifyRunTable)
      .where(and(...conditions))
      .execute();
    return result[0]?.count ?? 0;
  }

  // ==================== 日志 ====================

  async getRunLogs(
    runId: string,
    opts?: {
      level?: string;
      offset?: number;
      limit?: number;
    },
  ): Promise<any[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle
      .select()
      .from(apifyRunLogTable)
      .where(eq(apifyRunLogTable.run_id, runId))
      .$dynamic();
    if (opts?.level)
      query = query.where(eq(apifyRunLogTable.level, opts.level));
    query = query.orderBy(asc(apifyRunLogTable.timestamp));
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => ({
      id: r.id,
      runId: r.run_id,
      level: r.level,
      message: r.message,
      detail: safeJson(r.detail, {}),
      timestamp: r.timestamp ?? '',
      createdAt: r.created_at ?? '',
    }));
  }

  /** 内部追加运行日志（同时写入 DB + 推送到实时总线） */
  async appendRunLogInternal(
    runId: string,
    level: string,
    message: string,
    detail?: Record<string, unknown>,
  ): Promise<void> {
    const drizzle = await this.db.getDb();
    const ts = now();
    await drizzle
      .insert(apifyRunLogTable)
      .values({
        run_id: runId,
        level,
        message,
        detail: JSON.stringify(detail ?? {}),
        timestamp: ts,
        created_at: ts,
      })
      .execute();
    try {
      logBusInstance.publish({
        runId,
        level,
        message,
        detail: detail ?? {},
        timestamp: ts,
      });
    } catch {
      this.logger.warn(`LogBus 推送日志失败: runId=${runId}`);
    }
  }

  // ==================== 执行 ====================

  async stopActor(runId: string): Promise<any> {
    await this.markAborted(runId, '手动中止');
    return { id: runId, status: 'aborted' };
  }

  /** 写入运行输出（ActorKit.exit(output) 回传） */
  async setRunOutput(runId: string, output: unknown): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ id: apifyRunTable.id })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.id, runId))
      .limit(1)
      .execute();
    if (!rows[0]) return false;
    await drizzle
      .update(apifyRunTable)
      .set({ output: JSON.stringify(output ?? {}) })
      .where(eq(apifyRunTable.id, runId))
      .execute();
    return true;
  }

  async executeActor(
    actorId: string,
    input?: any,
    triggerType?: string,
    userId?: string,
    taskId?: string,
  ): Promise<string> {
    this.logger.log(
      `执行 Actor: actorId=${actorId}, triggerType=${triggerType}`,
    );

    await this.acquireConcurrencySlot(actorId, priorityOfTrigger(triggerType));

    // 获取 Actor 信息（需兼容 ActorService 的返回类型）
    const drizzle = await this.db.getDb();
    const actorRows = await drizzle
      .select()
      .from(apifyActorTable)
      .where(eq(apifyActorTable.id, actorId))
      .execute();
    const actor = actorRows[0];
    if (!actor) {
      this.releaseConcurrencySlot(actorId);
      throw new NotFoundException('Actor 不存在');
    }
    const actorJson = this.mapRawActor(actor);

    const id = uid();
    const ts = now();
    const maxRunRow = await drizzle
      .select({ max: sql<number>`MAX(run_number)` })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.actor_id, actorId))
      .execute();
    const runNumber = (maxRunRow[0]?.max ?? 0) + 1;

    // 1. 创建本次运行的独立 Dataset（每次运行一个数据集，互不串数据）
    const datasetId = uid();
    await drizzle
      .insert(apifyDatasetTable)
      .values({
        id: datasetId,
        name: `results-${id}`,
        actor_id: actorId,
        run_id: id,
        item_count: 0,
        cleaned: 0,
        created_at: ts,
      })
      .execute();

    // 2. 创建本次运行的独立 KV Store（kv_run_<runId>）
    const kvStoreId = `kv_run_${id}`;
    await drizzle
      .insert(apifyKvStoreTable)
      .values({
        id: kvStoreId,
        name: 'default',
        actor_id: actorId,
        key: '_meta',
        value: '{}',
        content_type: 'json',
        created_at: ts,
        updated_at: ts,
      })
      .execute();

    // 3. 创建本次运行的独立 Request Queue（queue_run_<runId>）
    const requestQueueId = `queue_run_${id}`;
    await this.requestQueueService.createQueue({
      name: 'default',
      queueId: requestQueueId,
      actorId,
      runId: id,
    });

    // 3.1 官方 SDK 输入约定：把 input 写入默认 KV 的 INPUT key（Actor.getInput() 读取）
    await drizzle
      .insert(apifyKvStoreTable)
      .values({
        id: kvStoreId,
        name: 'default',
        actor_id: actorId,
        key: 'INPUT',
        value: JSON.stringify(input ?? {}),
        content_type: 'application/json; charset=utf-8',
        created_at: ts,
        updated_at: ts,
      })
      .onConflictDoUpdate({
        target: [apifyKvStoreTable.id, apifyKvStoreTable.key],
        set: { value: JSON.stringify(input ?? {}), updated_at: ts },
      })
      .execute();

    // 4. 创建运行记录
    await drizzle
      .insert(apifyRunTable)
      .values({
        id,
        actor_id: actorId,
        task_id: taskId ?? '',
        run_number: runNumber,
        status: 'running',
        trigger_type: triggerType ?? 'manual',
        input: JSON.stringify(input ?? {}),
        output: '{}',
        dataset_id: datasetId,
        kv_store_id: kvStoreId,
        request_queue_id: requestQueueId,
        items_count: 0,
        requests_count: 0,
        retry_count: 0,
        config_snapshot: JSON.stringify(actorJson.runConfig || {}),
        user_id: userId ?? '',
        created_at: ts,
        started_at: ts,
        finished_at: '',
        duration_ms: 0,
        run_time_secs: 0,
        memory_mb: 0,
        error: '',
      })
      .execute();

    await drizzle
      .update(apifyActorTable)
      .set({
        total_runs: sql`total_runs + 1`,
        last_run_at: ts,
        last_run_status: 'running',
        updated_at: ts,
      })
      .where(eq(apifyActorTable.id, actorId))
      .execute();

    // 判断是否为通用采集模式（无自定义代码，有采集配置）
    // 源码以文件系统为准，scraper 类型且配置了 httpTemplate 即视为通用采集
    const isScraperMode =
      ['http', 'html', 'browser', 'crawlee', 'list-detail'].includes(actorJson.sourceType) &&
      actorJson.httpTemplate &&
      Object.keys(actorJson.httpTemplate).length > 0;

    if (isScraperMode) {
      const template = actorJson.httpTemplate || {};
      // site 模式已迁移到独立爬虫实体（apify_crawler），残留数据显式报错
      if (template.mode === 'site') {
        this.logger.error(`Actor ${actorJson.id} 仍是已废弃的 site 模式，请使用 /v2/crawlers`);
        throw new BadRequestException('site 模式已迁移到爬虫实体（/v2/crawlers），请创建爬虫而非 Actor');
      }
      // 配置即引擎（显式声明）：sourceType=crawlee 且 mode∈{http,html} → 官方 SDK 配置驱动；
      // 其余（XPath/browser/list-detail/未声明）一律走进程内 ScraperService
      const crawleeCompatible =
        actorJson.sourceType === 'crawlee' &&
        ['http', 'html'].includes(template.mode);
      if (crawleeCompatible) {
        this.runCrawleeConfiguredActor(
          actorJson,
          id,
          runNumber,
          datasetId,
          kvStoreId,
          requestQueueId,
          input || {},
          ts,
        ).catch((err) => {
          this.logger.error(`Crawlee 配置驱动执行异常: ${err.message}`);
        });
      } else {
        // 使用通用采集引擎（进程内执行）
        this.executeGenericScraper(
          actorJson,
          id,
          datasetId,
          input || {},
          ts,
        ).catch((err) => {
          this.logger.error(`通用采集执行异常: ${err.message}`);
        });
      }
    } else {
      // 后台执行 Actor 自定义代码（子进程）
      this.runActorProcess(
        actorJson,
        id,
        runNumber,
        datasetId,
        kvStoreId,
        requestQueueId,
        input || {},
        ts,
      ).catch((err) => {
        this.logger.error(`Actor 执行异常: ${err.message}`);
      });
    }

    return id;
  }

  /**
   * 执行爬虫运行（整站采集独立入口，不复用 executeActor 的 site 分支）
   *
   * - 固定 dataset `results-<crawlerId>`（跨 run 幂等积累），run.dataset_id 直接挂它，
   *   使 run 详情页 dataset 展示/items_count 校准天然正确
   * - run 记录 actor_id='' + crawler_id=<crawlerId>，复用 run 全套基础设施（日志/中止/超时/webhook）
   * - 构造 site 模式伪 actorJson（crawlerToSiteHttpTemplate）驱动既有 runSiteCrawler 编排
   */
  async executeCrawlerRun(
    crawlerId: string,
    input?: any,
    triggerType?: string,
    userId?: string,
  ): Promise<string> {
    this.logger.log(`执行爬虫: crawlerId=${crawlerId}, triggerType=${triggerType}`);

    await this.acquireConcurrencySlot(crawlerId, priorityOfTrigger(triggerType));

    // 主体包 try/catch：任何创建阶段的异常都释放并发槽位（防泄漏）
    try {
      const crawler = await this.crawlerService.getCrawlerById(crawlerId);
      if (!crawler) {
        throw new NotFoundException('爬虫不存在');
      }
      // fromStart：从头重试，先重置 frontier（等价全量重置重采）。
      // 消费后从 input 剥离，避免残留进 run.input 导致后续普通重试误触发重置
      const fromStart = input?.fromStart === true;
      if (fromStart) {
        delete input.fromStart;
        const reset = await this.frontierService.resetForFullCrawl(crawlerId).catch(() => 0);
        this.logger.log(`爬虫从头重试: frontier 重置 ${reset} 行`);
      }
      const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    const maxRunRow = await drizzle
      .select({ max: sql<number>`MAX(run_number)` })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.crawler_id, crawlerId))
      .execute();
    const runNumber = (maxRunRow[0]?.max ?? 0) + 1;

    // 1. 固定 dataset：results-<crawlerId>（getOrCreate 幂等，跨 run 积累）
    // 校验 defaultDatasetId 仍可用（可能已被删除 cleaned=1），失效则重建
    let datasetId = crawler.defaultDatasetId
      ? (await this.datasetService.getDatasetById(crawler.defaultDatasetId))?.id
      : '';
    if (!datasetId) {
      const targetName = `results-${crawlerId}`;
      const existing = await this.datasetService.getDatasetByName(targetName);
      datasetId = existing
        ? existing.id
        : (await this.datasetService.createDataset({ name: targetName, actorId: '', crawlerId })).id;
      await drizzle
        .update(apifyCrawlerTable)
        .set({ default_dataset_id: datasetId })
        .where(eq(apifyCrawlerTable.id, crawlerId))
        .execute();
    }

    // 2. 本次运行的独立 KV Store（kv_run_<runId>）
    const kvStoreId = `kv_run_${id}`;
    await drizzle
      .insert(apifyKvStoreTable)
      .values({
        id: kvStoreId,
        name: 'default',
        actor_id: crawlerId,
        key: '_meta',
        value: '{}',
        content_type: 'json',
        created_at: ts,
        updated_at: ts,
      })
      .execute();

    // 3. 本次运行的独立 Request Queue（queue_run_<runId>）
    const requestQueueId = `queue_run_${id}`;
    await this.requestQueueService.createQueue({
      name: 'default',
      queueId: requestQueueId,
      actorId: crawlerId,
      runId: id,
    });

    // 3.1 官方 SDK 输入约定：input 写入默认 KV 的 INPUT key
    await drizzle
      .insert(apifyKvStoreTable)
      .values({
        id: kvStoreId,
        name: 'default',
        actor_id: crawlerId,
        key: 'INPUT',
        value: JSON.stringify(input ?? {}),
        content_type: 'application/json; charset=utf-8',
        created_at: ts,
        updated_at: ts,
      })
      .onConflictDoUpdate({
        target: [apifyKvStoreTable.id, apifyKvStoreTable.key],
        set: { value: JSON.stringify(input ?? {}), updated_at: ts },
      })
      .execute();

    // 4. 创建运行记录（crawler run：actor_id 置空，crawler_id 关联）
    await drizzle
      .insert(apifyRunTable)
      .values({
        id,
        actor_id: '',
        crawler_id: crawlerId,
        task_id: '',
        run_number: runNumber,
        status: 'running',
        trigger_type: triggerType ?? 'manual',
        input: JSON.stringify(input ?? {}),
        output: '{}',
        dataset_id: datasetId,
        kv_store_id: kvStoreId,
        request_queue_id: requestQueueId,
        items_count: 0,
        requests_count: 0,
        retry_count: 0,
        config_snapshot: JSON.stringify({ timeoutSec: crawler.timeoutSec }),
        user_id: userId ?? '',
        created_at: ts,
        started_at: ts,
        finished_at: '',
        duration_ms: 0,
        run_time_secs: 0,
        memory_mb: 0,
        error: '',
      })
      .execute();

    await drizzle
      .update(apifyCrawlerTable)
      .set({
        total_runs: sql`total_runs + 1`,
        last_run_at: ts,
        last_run_status: 'running',
        updated_at: ts,
      })
      .where(eq(apifyCrawlerTable.id, crawlerId))
      .execute();

    // 5. 构造 site 模式伪 actorJson，复用 runSiteCrawler 编排（采集/解析/清理）
    const actorJson = {
      id: crawler.id,
      name: crawler.name,
      sourceType: 'html',
      httpTemplate: crawlerToSiteHttpTemplate(crawler),
      runConfig: { timeoutSec: crawler.timeoutSec },
    };
      this.runSiteCrawler(
        actorJson,
        id,
        runNumber,
        datasetId,
        kvStoreId,
        requestQueueId,
        input || {},
        ts,
      ).catch((err) => {
        this.logger.error(`爬虫执行异常: ${err.message}`);
      });

      return id;
    } catch (err) {
      this.releaseConcurrencySlot(crawlerId);
      throw err;
    }
  }

  /** 在子进程中实际执行 Actor 代码 */
  private async runActorProcess(
    actor: any,
    runId: string,
    runNumber: number,
    datasetId: string,
    kvStoreId: string,
    requestQueueId: string,
    input: any,
    startedAt: string,
    mainFile = 'src/main.js',
    onBeforeFinish?: (
      runId: string,
      status: string,
      error?: string,
    ) => Promise<void>,
    extraEnv?: Record<string, string>,
  ): Promise<void> {
    const { spawn } = await import('child_process');
    const path = await import('path');
    const fs = await import('fs');
    const root = await this.workspaceService.getWorkspacePath(actor.id);

    // 确保工作区文件完整
    await this.workspaceService.ensureWorkspace(actor.id);
    const mainJs = path.join(root, mainFile);
    if (!fs.existsSync(mainJs)) {
      await this.finishRun(runId, 'failed', '源码文件不存在', 0, datasetId);
      return;
    }

    // 读取源码，用于后续检测 ESM 语法和依赖
    let mainJsContent = '';
    try {
      mainJsContent = await fs.promises.readFile(mainJs, 'utf-8');
    } catch {
      // 忽略
    }

    // 依赖分析：基于 main.js 源码（官方 SDK 写法，import 裸依赖即可被检测）
    let dependencySource = mainJsContent;

    // 自动生成/合并 package.json（无变化不写）
    const pkgPath = path.join(root, 'package.json');
    let existingPkgJson: string | null = null;
    if (fs.existsSync(pkgPath)) {
      try {
        existingPkgJson = await fs.promises.readFile(pkgPath, 'utf-8');
      } catch {
        // 忽略
      }
    }
    if (dependencySource) {
      const hasEsmSyntax =
        /\bimport\s+/.test(dependencySource) ||
        /\bexport\s+/.test(dependencySource) ||
        /\bawait\b/.test(dependencySource);

      if (hasEsmSyntax) {
        const newPkg = generatePackageJson(existingPkgJson, dependencySource, actor.id);
        if (newPkg) {
          try {
            await fs.promises.writeFile(pkgPath, JSON.stringify(newPkg, null, 2) + '\n', 'utf-8');
            this.logger.log(`已自动生成/更新 package.json (${Object.keys(newPkg.dependencies || {}).length} 个依赖)`);
          } catch (err: any) {
            this.logger.warn(`自动生成 package.json 失败: ${err.message}`);
          }
        }
      }
    }

    // 安装依赖（如果有 package.json）
    if (fs.existsSync(pkgPath)) {
      try {
        const { execSync } = await import('child_process');
        this.logger.log(`安装运行依赖: ${root}`);
        await this.appendRunLogInternal(runId, 'info', `📦 安装依赖中…`);
        execSync('npm install --production --no-fund --no-audit', {
          cwd: root, stdio: 'pipe', timeout: 120_000,
        });
        this.logger.log(`运行依赖安装完成`);
      } catch (err: any) {
        const msg = `依赖安装失败: ${err.message}`;
        this.logger.warn(msg);
        await this.appendRunLogInternal(runId, 'warn', `⚠️ ${msg}`);
        // 不阻断执行，部分无依赖脚本仍可运行
      }
    }

    // 生成 API Token — 短时效 JWT，供官方 apify SDK（apify-client）以 Bearer 头调用宿主 v2 API
    const JWT_SECRET = process.env.JWT_SECRET;
    const actorToken = JWT_SECRET
      ? jwt.sign(
          { userId: 'actor', username: 'actor-runner', role: 'admin' },
          JWT_SECRET,
          { expiresIn: '1h' },
        )
      : '';

    const API_PORT = process.env.PORT || '3002';

    // 代理：从 httpTemplate 提取（proxyList 优先，其次 proxyUrl），供 crawlee ProxyConfiguration 使用
    const proxyList = actor.httpTemplate?.proxyList || [];
    const proxyUrl = actor.httpTemplate?.proxyUrl || '';
    const proxyUrls = [...proxyList, ...(proxyUrl ? [proxyUrl] : [])]
      .filter(Boolean)
      .join(',');

    // 官方 apify SDK 环境变量契约（APIFY_IS_AT_HOME=1 平台模式直连宿主 /v2）
    const env: Record<string, string> = {
      APIFY_IS_AT_HOME: '1',
      APIFY_TOKEN: actorToken,
      APIFY_API_BASE_URL: `http://127.0.0.1:${API_PORT}`,
      APIFY_API_PUBLIC_BASE_URL: `http://127.0.0.1:${API_PORT}`,
      ACTOR_RUN_ID: runId,
      ACTOR_ID: actor.id,
      // SDK resolveStoreId 依赖此变量决定 actor 级持久 store（kv_actor_<id>），跨运行保持 state
      ACTOR_ACTOR_ID: actor.id,
      // 默认存储 id 必须注入实际 per-run id（官方默认值是 'default'）
      ACTOR_DEFAULT_DATASET_ID: datasetId,
      ACTOR_DEFAULT_KEY_VALUE_STORE_ID: kvStoreId || '',
      ACTOR_DEFAULT_REQUEST_QUEUE_ID: requestQueueId || '',
      ACTOR_PROXY_URLS: proxyUrls,
      APIFY_PROXY_URLS: proxyUrls,
      APIFY_LOG_LEVEL: 'DEBUG',
      PATH: process.env.PATH || '',
      HOME: process.env.HOME || '',
      USER: process.env.USER || '',
      NODE_ENV: process.env.NODE_ENV || 'production',
      NODE_PATH: path.join(root, 'node_modules'),
      ...(extraEnv || {}),
    };

    // detached 使子进程成为独立进程组组长，abort/超时可用负 pid 连孙进程一起杀
    const child = spawn('node', [mainJs], {
      cwd: root,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: true,
    });
    this.childProcesses.set(runId, { child });

    let stdoutBuffer = '';
    let stderrBuffer = '';
    let finished = false;
    const timeoutMs = (actor.runConfig?.timeoutSec ?? 300) * 1000;

    /** 幂等执行 finishRun，防止超时与退出回调竞态 */
    const doFinish = async (
      status: string,
      error?: string,
      durationMs?: number,
    ) => {
      if (finished) return;
      finished = true;
      // 清理子进程注册表（exit/error 回调都走这里，不会漏清）
      const entry = this.childProcesses.get(runId);
      if (entry?.killTimer) clearTimeout(entry.killTimer);
      this.childProcesses.delete(runId);
      clearTimeout(finishDelay);
      this.releaseConcurrencySlot(actor.id);
      if (stdoutBuffer.trim()) {
        this.appendRunLogInternal(runId, 'info', stdoutBuffer.trim()).catch(
          () => {},
        );
      }
      if (stderrBuffer.trim()) {
        this.appendRunLogInternal(runId, 'error', stderrBuffer.trim()).catch(
          () => {},
        );
      }
      // 子进程退出前回调（整站采集：导入快照 manifest，无论成败均执行，保证断点续采）
      if (onBeforeFinish) {
        try {
          await onBeforeFinish(runId, status, error);
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          this.logger.warn(`onBeforeFinish 执行失败: runId=${runId}, ${errMsg}`);
          this.appendRunLogInternal(runId, 'warn', `⚠️ 快照索引导入失败: ${errMsg}`).catch(() => {});
        }
      }
      await this.finishRun(
        runId,
        status,
        error,
        durationMs ?? 0,
        datasetId,
      );
    };

    const finishDelay = setTimeout(() => {
      this.killRunProcess(runId);
      this.appendRunLogInternal(runId, 'warn', '运行超时，已终止').catch(
        () => {},
      );
      doFinish(
        'timeout',
        '运行超时',
        Date.now() - new Date(startedAt).getTime(),
      );
    }, timeoutMs);

    // 日志解析：官方 @apify/log 输出格式 `\x1b[32m INFO\x1b[39m \x1b[33mActor\x1b[39m: message`，
    // 剥离 ANSI 颜色码后识别 LEVEL；裸行（堆栈续行等）沿用上一行级别
    let lastLevel = 'info';
    const parseLogLine = (line: string, fallbackLevel: string) => {
      // 剥离 ANSI escape codes
      const plain = line.replace(/\x1b\[[0-9;]*m/g, '');
      const trimmed = plain.trim();
      if (!trimmed) return null;

      // 官方格式：`<LEVEL> <prefix>: <message>` 或 `<LEVEL>  <message>`（无 prefix）
      const levelMatch = trimmed.match(/^(OFF|ERROR|WARN|WARNING|INFO|DEBUG|PERF|SFAIL|SOFT_FAIL|EXCEPTION)\s+(.*)$/);
      if (levelMatch) {
        const rawLevel = levelMatch[1].toUpperCase();
        const level =
          rawLevel === 'ERROR' || rawLevel === 'EXCEPTION'
            ? 'error'
            : rawLevel === 'WARN' || rawLevel === 'WARNING' || rawLevel === 'SFAIL' || rawLevel === 'SOFT_FAIL'
              ? 'warn'
              : rawLevel === 'DEBUG' || rawLevel === 'PERF'
                ? 'debug'
                : 'info';
        lastLevel = level;
        // 去掉 `<prefix>:` 前缀（冒号后保留 message）
        const message = levelMatch[2].replace(/^[^:]+:\s*/, '');
        return { level, message: message || trimmed };
      }

      // 旧 `[warn]/[error]` 前缀（存量兜底）
      const legacy = trimmed.match(/^\[(warn|error|debug|log)\]\s*(.*)$/);
      if (legacy) {
        const level = legacy[1] === 'log' ? 'info' : legacy[1];
        lastLevel = level;
        return { level, message: legacy[2] };
      }

      // 裸行：沿用上一行级别（fallback 用于首行/无上下文）
      return { level: lastLevel, message: trimmed };
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split('\n');
      stdoutBuffer = lines.pop() || '';

      for (const line of lines) {
        const parsed = parseLogLine(line, 'info');
        if (parsed) this.appendRunLogInternal(runId, parsed.level, parsed.message);
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString();
      const lines = stderrBuffer.split('\n');
      stderrBuffer = lines.pop() || '';
      for (const line of lines) {
        // @apify/log 的 ERROR 级走 console.error（stderr）；其余裸行按 error 记
        const parsed = parseLogLine(line, 'error');
        if (parsed) this.appendRunLogInternal(runId, parsed.level === 'info' ? 'error' : parsed.level, parsed.message);
      }
    });

    child.on('exit', async (code, signal) => {
      const elapsedMs = Date.now() - new Date(startedAt).getTime();
      const status =
        signal === 'SIGTERM' ? 'timeout' : code === 0 ? 'succeeded' : 'failed';
      let error = code !== 0 && !signal ? `进程退出码: ${code}` : undefined;

      // 检测常见错误并给出清晰提示
      if (code !== 0 && !signal) {
        const combined = `${stdoutBuffer}\n${stderrBuffer}`;
        if (combined.includes('ERR_MODULE_NOT_FOUND') || combined.includes('Cannot find package')) {
          const missingMatch = combined.match(/Cannot find package '([^']+)'/);
          const missingPkg = missingMatch ? missingMatch[1] : '未识别';
          const hint =
            missingPkg !== '未识别'
              ? `缺少依赖 "${missingPkg}" — 请在 Actor 源码目录创建 package.json 并添加 "dependencies": { "${missingPkg}": "版本号" }`
              : '缺少外部依赖 — 请在 Actor 源码目录创建 package.json，添加 "type": "module" 和必要的 dependencies';
          await this.appendRunLogInternal(
            runId, 'warn',
            `💡 ${hint}`,
          );
          error = `缺少依赖 "${missingPkg}"`;
        } else if (combined.includes('SyntaxError')) {
          const synMatch = combined.match(/SyntaxError: ([^\n]+)/);
          const syn = synMatch ? synMatch[1].trim() : '语法错误';
          await this.appendRunLogInternal(runId, 'warn', `💡 Actor 代码存在语法错误: ${syn}`);
          error = `代码语法错误: ${syn}`;
        }
      }

      // 将剩余未刷新的 stderr 写入日志
      if (stderrBuffer.trim()) {
        await this.appendRunLogInternal(runId, 'error', stderrBuffer.trim());
        stderrBuffer = '';
      }

      await doFinish(status, error, elapsedMs);
    });

    child.on('error', async (err) => {
      await doFinish(
        'failed',
        err.message,
        Date.now() - new Date(startedAt).getTime(),
      );
    });
  }

  /** 完成运行 */
  private async finishRun(
    runId: string,
    status: string,
    error?: string,
    durationMs?: number,
    datasetId?: string,
  ): Promise<void> {
    const drizzle = await this.db.getDb();
    const ts = now();

    // 先查 run 行（actor_id / dataset_id / status / kv_store_id / task_id），再做更新——保证更新失败也不影响 actor 状态回写
    const runRows = await drizzle
      .select({
        actorId: apifyRunTable.actor_id,
        crawlerId: apifyRunTable.crawler_id,
        datasetId: apifyRunTable.dataset_id,
        kvStoreId: apifyRunTable.kv_store_id,
        status: apifyRunTable.status,
        taskId: apifyRunTable.task_id,
      })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.id, runId))
      .limit(1)
      .execute();
    const runRow = runRows[0];

    // 官方 SDK 输出约定：从默认 KV 的 OUTPUT key 读取 actor 输出，回填 run.output
    let outputValue: unknown = null;
    if (runRow?.kvStoreId) {
      const outputRows = await drizzle
        .select({ value: apifyKvStoreTable.value })
        .from(apifyKvStoreTable)
        .where(and(eq(apifyKvStoreTable.id, runRow.kvStoreId), eq(apifyKvStoreTable.key, 'OUTPUT')))
        .limit(1)
        .execute();
      if (outputRows[0]?.value) outputValue = safeJson(outputRows[0].value, outputRows[0].value);
    }

    // aborted 优先：用户已中止的运行不允许被晚到的退出回调覆盖为 succeeded/failed/timeout。
    // abortRun/stopActor 先落库 'aborted'，这里发现后只补统计字段，状态保持 aborted。
    let effectiveStatus = status;
    let effectiveError = error;
    const preserveAborted =
      runRow?.status === 'aborted' && status !== 'aborted';
    if (preserveAborted) {
      effectiveStatus = 'aborted';
      effectiveError = undefined;
    }

    // 校准 items_count：以该运行数据集的真实条目数为准（消除各写路径计数漂移）
    const calibrated = runRow?.datasetId
      ? (await drizzle
          .select({ c: count() })
          .from(apifyDatasetItemTable)
          .where(eq(apifyDatasetItemTable.dataset_id, runRow.datasetId))
          .execute())[0]?.c ?? 0
      : undefined;

    // 校准 requests_count：以该运行请求队列的 handled 总数为准（创建时默认 0，从未回填）
    const rqCalibrated = runId
      ? (await drizzle
          .select({ c: sum(apifyRequestQueueTable.handled_request_count) })
          .from(apifyRequestQueueTable)
          .where(eq(apifyRequestQueueTable.run_id, runId))
          .execute())[0]?.c ?? 0
      : undefined;

    const updateData: Record<string, unknown> = {
      updated_at: ts,
      duration_ms: durationMs || 0,
      run_time_secs: Math.round((durationMs || 0) / 1000),
    };
    if (!preserveAborted) {
      // aborted 状态由 markAborted 写入（含 finished_at/error），此处不覆盖
      updateData.status = effectiveStatus;
      updateData.finished_at = ts;
      updateData.error = effectiveError || '';
    }
    if (calibrated !== undefined) updateData.items_count = calibrated;
    if (rqCalibrated !== undefined) updateData.requests_count = Number(rqCalibrated) || 0;
    if (datasetId) updateData.dataset_id = datasetId;
    if (outputValue !== null) updateData.output = JSON.stringify(outputValue);
    await drizzle
      .update(apifyRunTable)
      .set(updateData)
      .where(eq(apifyRunTable.id, runId))
      .execute();

    // 回写所属任务（任务触发的运行）：运行次数 +1 + 最近运行状态
    if (runRow?.taskId && !preserveAborted) {
      await drizzle
        .update(apifyTaskTable)
        .set({
          total_runs: sql`${apifyTaskTable.total_runs} + 1`,
          last_run_at: ts,
          last_run_status: effectiveStatus.toUpperCase(),
          updated_at: ts,
        })
        .where(eq(apifyTaskTable.id, runRow.taskId))
        .execute();
    }

    if (runRow && !preserveAborted) {
      await drizzle
        .update(apifyActorTable)
        .set({
          last_run_at: ts,
          last_run_status: effectiveStatus,
          updated_at: ts,
        })
        .where(eq(apifyActorTable.id, runRow.actorId))
        .execute();
      // crawler run：回写爬虫最近运行状态（actor_id 为空，走 crawler_id 分支）
      if (runRow.crawlerId) {
        await drizzle
          .update(apifyCrawlerTable)
          .set({
            last_run_at: ts,
            last_run_status: effectiveStatus,
            updated_at: ts,
          })
          .where(eq(apifyCrawlerTable.id, runRow.crawlerId))
          .execute();
      }
    }

    const statusLabel =
      effectiveStatus === 'succeeded' ? '成功'
      : effectiveStatus === 'failed' ? '失败'
      : effectiveStatus === 'timeout' ? '超时'
      : effectiveStatus === 'aborted' ? '已中止'
      : effectiveStatus;
    await this.appendRunLogInternal(runId, 'info', `运行${statusLabel}`);
    logBusInstance.publishStatus(runId, effectiveStatus, {
      runId,
      finishedAt: ts,
      error: effectiveError,
    });

    // 触发 webhook 投递（fire-and-forget，不阻塞 run 收尾）
    if (runRow?.actorId) {
      void this.webhookService
        .deliverRunFinished({
          runId,
          actorId: runRow.actorId,
          status: effectiveStatus,
          error: effectiveError,
          finishedAt: ts,
        })
        .catch(() => {});
    }
    // crawler run：按 crawler_id 投递（webhook 已迁移到 crawler_id 关联）
    if (runRow?.crawlerId) {
      void this.webhookService
        .deliverRunFinished({
          runId,
          actorId: '',
          crawlerId: runRow.crawlerId,
          status: effectiveStatus,
          error: effectiveError,
          finishedAt: ts,
        })
        .catch(() => {});
    }
  }

  // ==================== 整站采集执行（mode: site，模块 A 爬虫） ====================

  /**
   * 整站采集执行（mode: site）— 模块 A 爬虫 + 模块 B 解析编排
   *
   * 触发模式（input.mode）：
   * - 缺省 / 'incremental' → 增量采集 → 增量解析（pending）
   * - 'full'               → 全量采集（重置 frontier）→ 全量重放解析
   * - 'crawl' / 'crawl-only' → 仅采集
   * - 'parse' / 'parse-only' → 仅解析（不采集，站点改版重放场景）
   */
  private async runSiteCrawler(
    actor: any,
    runId: string,
    runNumber: number,
    datasetId: string,
    kvStoreId: string,
    requestQueueId: string,
    input: any,
    startedAt: string,
  ): Promise<void> {
    const mode = input?.mode || 'incremental';
    const parseOnly = ['parse', 'parse-only'].includes(mode);
    // 全量重放：parse 端点 input.full=true 或编排模式 full
    const isFullReplay = input?.full === true || mode === 'full';

    // 存量分类回填（幂等）：URL/快照行按 URL 重算菜单分类，
    // 配置变更后每次 run 自动补齐历史数据（快照页分类树数据源）
    try {
      const rules = parseCategoryRules((actor.httpTemplate || {}).categoryRules);
      await this.crawlService.backfillCategories(actor.id, rules);
    } catch (err: unknown) {
      this.logger.warn(`分类回填失败: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 解析阶段（纯离线；仅解析模式触发 —— 采集 run 不再自动解析，改为快照页按任务手动触发）
    const runParse = async (): Promise<void> => {
      try {
        const label = isFullReplay ? '全量重放' : '增量 pending';
        await this.appendRunLogInternal(runId, 'info', `🔍 离线解析阶段（${label}）`);
        const result = await this.parseService.runParsePhase(actor, runId, input, datasetId);
        await this.appendRunLogInternal(
          runId,
          'info',
          `✅ 解析完成: 处理 ${result.total} 快照, 抽取 ${result.done}, ` +
            `跳过 ${result.skipped}, 失败 ${result.failed}, ` +
            `新增条目 ${result.newItems}（去重 ${result.duplicateItems}）, 发现链接 ${result.linksFound}`,
        );
        // 数据质检：解析完成后自动生成报告（失败不影响 run 流程）
        try {
          const report = await this.qualityService.generateReport(actor.id, runId, datasetId, {
            done: result.done,
            failed: result.failed,
            newItems: result.newItems,
          });
          await this.appendRunLogInternal(
            runId,
            'info',
            `📊 质检完成: ${report.status.toUpperCase()}（命中率 ${report.metrics.hitRate === null ? '-' : Math.round(report.metrics.hitRate * 100) + '%'}, ` +
              `问题 ${report.issues.length} 项）`,
          );
        } catch (err: unknown) {
          this.logger.warn(
            `质检失败: crawler=${actor.id}, run=${runId}, ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.error(`解析阶段失败: ${errMsg}`);
        this.appendRunLogInternal(runId, 'warn', `⚠️ 解析阶段异常: ${errMsg}`).catch(() => {});
      }
    };

    // 快照保留策略清理（run 收尾，幂等）
    const runCleanup = async (): Promise<void> => {
      try {
        const siteConfig = parseSiteConfig(actor.httpTemplate || {});
        const result = await this.crawlService.cleanupSnapshots(actor.id, siteConfig);
        if (result.deletedRows > 0) {
          await this.appendRunLogInternal(
            runId,
            'info',
            `🧹 快照保留策略清理: 删除 ${result.deletedRows} 个过期快照（${result.deletedFiles} 文件）`,
          );
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`快照清理失败: ${errMsg}`);
      }
    };

    // 仅解析模式：不采集，直接解析后收尾（不启动子进程 → 手动释放并发槽位）
    if (parseOnly) {
      await runParse();
      await runCleanup();
      await this.finishRun(runId, 'succeeded', undefined, 0, datasetId);
      this.releaseConcurrencySlot(actor.id);
      return;
    }

    // 采集阶段
    let prepared;
    try {
      prepared = await this.crawlService.executeSiteCrawl(actor, runId, input);
    } catch (err: any) {
      await this.appendRunLogInternal(runId, 'error', `整站采集准备失败: ${err.message}`);
      await this.finishRun(runId, 'failed', err.message, 0, datasetId);
      this.releaseConcurrencySlot(actor.id);
      return;
    }

    if (prepared.skipped) {
      await this.appendRunLogInternal(runId, 'info', '🕳️ 无到期 URL，本次采集跳过（增量空转）');
      await runCleanup();
      await this.finishRun(runId, 'succeeded', undefined, 0, datasetId);
      this.releaseConcurrencySlot(actor.id);
      return;
    }

    // site 配置的 timeoutSec 覆盖 run 级默认超时
    const siteTimeoutSec = parseSiteConfig(actor.httpTemplate || {}).timeoutSec;
    const runActor = {
      ...actor,
      runConfig: { ...(actor.runConfig || {}), timeoutSec: siteTimeoutSec },
    };

    // 组合回调：子进程退出后先导入 manifest（采集产物），最后保留策略清理（解析已移出采集流程）
    const originalOnBeforeFinish = prepared.onBeforeFinish;
    const onBeforeFinish = async (rId: string, status: string, error?: string) => {
      if (originalOnBeforeFinish) {
        await originalOnBeforeFinish(rId, status, error);
      }
      await runCleanup();
    };

    await this.appendRunLogInternal(
      runId,
      'info',
      `🕷️ 整站采集模式（HttpCrawler 快照）批次: ${prepared.batchCount ?? 0} 条 URL`,
    );
    await this.runActorProcess(
      runActor,
      runId,
      runNumber,
      datasetId,
      kvStoreId,
      requestQueueId,
      input,
      startedAt,
      prepared.mainFile,
      onBeforeFinish,
      prepared.env,
    );
  }

  // ==================== Crawlee 配置驱动执行 ====================

  /**
   * Crawlee 配置驱动执行：把 httpTemplate 生成 crawlee 脚本（CheerioCrawler）并以子进程运行。
   *
   * 生成到 src/crawlee-main.js（不动用户源码），复用子进程机制的日志/中止/超时/依赖安装；
   * 存储经 crawlee-adapter 落宿主，CSS 选择器用 cheerio 原生，JSON 用内嵌 JSONPath。
   */
  private async runCrawleeConfiguredActor(
    actor: any,
    runId: string,
    runNumber: number,
    datasetId: string,
    kvStoreId: string,
    requestQueueId: string,
    input: any,
    startedAt: string,
  ): Promise<void> {
    const path = await import('path');
    const fs = await import('fs');
    const root = await this.workspaceService.getWorkspacePath(actor.id);
    await this.workspaceService.ensureWorkspace(actor.id);

    const mainJs = this.buildCrawleeMainJs(actor.httpTemplate || {}, input);
    await fs.promises.writeFile(path.join(root, 'src', 'crawlee-main.js'), mainJs, 'utf-8');
    await this.appendRunLogInternal(runId, 'info', '🤖 Crawlee 配置驱动模式（CheerioCrawler）');
    this.logger.log(`Crawlee 配置驱动脚本已生成: actorId=${actor.id}, runId=${runId}`);

    await this.runActorProcess(
      actor, runId, runNumber, datasetId, kvStoreId, requestQueueId, input, startedAt,
      'src/crawlee-main.js',
    );
  }

  /** 生成 Crawlee 配置驱动脚本源码（配置经 JSON 序列化嵌入，无代码注入） */
  private buildCrawleeMainJs(template: any, input: any): string {
    const safeInput = input || {};
    const startUrls = (template.startUrls?.length
      ? template.startUrls.map((u: any) => u?.url || u)
      : [template.url || safeInput.url || ''])
      .filter(Boolean);
    const fields = (template.extractFields || template.fields || [])
      .map((f: any) => ({
        name: f?.name || f?.key || 'field',
        selector: f?.selector || f?.path || '',
        attribute: f?.attribute || 'text',
        type: f?.type || 'auto',
        defaultValue: f?.defaultValue ?? null,
      }))
      .filter((f: any) => f.selector);

    const config = {
      mode: ['http', 'html'].includes(template.mode) ? template.mode : 'html',
      startUrls,
      itemSelector: template.itemSelector || '',
      fields,
      maxItems: safeInput.maxItems || template.maxItems || 1000,
      concurrentRequests: template.concurrentRequests || 3,
    };

    return `/**
 * 由系统生成的 Crawlee 配置驱动脚本（sourceType=crawlee）
 * 配置来源: httpTemplate，修改请在 Actor 配置中操作
 * 基于官方 apify SDK（Actor.main）运行
 */
import { Actor, Dataset, log } from 'apify';
import { CheerioCrawler, ProxyConfiguration } from 'crawlee';

await Actor.init();

const CONFIG = ${JSON.stringify(config, null, 2)};
const proxyUrls = (process.env.ACTOR_PROXY_URLS || '').split(',').filter(Boolean);

/** 简易 JSONPath 取值（http 模式用） */
function resolveJsonPath(obj, path) {
  if (!path || obj === null || obj === undefined) return undefined;
  const cleanPath = path.replace(/^\\$\\.?/, '');
  if (!cleanPath) return obj;
  let current = obj;
  for (const part of cleanPath.split('.')) {
    if (current === null || current === undefined) return undefined;
    const arrMatch = part.match(/^(\\w+)?\\[(\\d+)\\]$/);
    if (arrMatch) {
      const [, key, indexStr] = arrMatch;
      const idx = parseInt(indexStr, 10);
      if (key) current = current[key];
      if (Array.isArray(current)) current = current[idx];
      else return undefined;
    } else if (Array.isArray(current)) {
      return undefined;
    } else {
      current = current[part];
    }
  }
  return current;
}

function castField(v, f) {
  if (v === null || v === undefined || v === '') return f.defaultValue ?? null;
  if (f.type === 'number') return Number(v) || 0;
  if (f.type === 'boolean') return v === true || v === 'true' || v === '1';
  return String(v);
}

await Actor.main(async () => {
  const queue = await Actor.openRequestQueue();
  await queue.addRequests(CONFIG.startUrls.map((url) => ({ url })));

  const crawler = new CheerioCrawler({
    requestQueue: queue,
    maxRequestsPerCrawl: CONFIG.maxItems,
    maxConcurrency: CONFIG.concurrentRequests,
    requestHandlerTimeoutSecs: 60,
    ...(proxyUrls.length > 0 ? { proxyConfiguration: new ProxyConfiguration({ proxyUrls }) } : {}),
    async requestHandler({ request, $ }) {
      try {
        const items = [];
        if (CONFIG.mode === 'http') {
          let json = null;
          try { json = JSON.parse($('body').text()); } catch { /* 非 JSON 响应 */ }
          const rawList = CONFIG.itemSelector ? resolveJsonPath(json, CONFIG.itemSelector) : null;
          const list = Array.isArray(rawList) ? rawList : (rawList ? [rawList] : (Array.isArray(json) ? json : []));
          for (const raw of list) {
            const item = {};
            for (const f of CONFIG.fields) {
              item[f.name] = castField(resolveJsonPath(raw, f.selector), f);
            }
            if (Object.values(item).some((v) => v !== null)) items.push(item);
          }
        } else if (CONFIG.itemSelector) {
          $(CONFIG.itemSelector).each((_, el) => {
            const item = {};
            for (const f of CONFIG.fields) {
              let v = null;
              if (f.attribute && f.attribute !== 'text') {
                v = $(el).find(f.selector).first().attr(f.attribute) || null;
              } else {
                v = $(el).find(f.selector).first().text().trim() || null;
              }
              item[f.name] = castField(v, f);
            }
            if (Object.values(item).some((v) => v !== null)) items.push(item);
          });
        } else {
          const text = $('body').text().trim();
          items.push({ url: request.url, text: text.substring(0, 2000), length: text.length });
        }
        if (items.length > 0) await Dataset.pushData(items);
        else log.warn(\`未提取到数据: \${request.url}\`);
      } catch (err) {
        log.error(\`提取失败: \${request.url} — \${err?.message || err}\`);
      }
    },
  });

  await crawler.run();
  const dataset = await Actor.openDataset();
  const info = await dataset.getInfo();
  await Actor.setValue('OUTPUT', { items: info?.itemCount ?? 0 });
});
`;
  }

  // ==================== 通用采集引擎执行 ====================

  /**
   * 使用通用采集引擎执行 Actor（进程内执行，不启动子进程）
   *
   * 适用于 sourceType 为 http/html/browser 且配置了 httpTemplate 的 Actor。
   */
  private async executeGenericScraper(
    actor: any,
    runId: string,
    datasetId: string,
    input: any,
    startedAt: string,
  ): Promise<void> {
    this.logger.log(`通用采集执行: actorId=${actor.id}, runId=${runId}`);

    // 中止控制器：markAborted 触发 abort，超时定时器兜底
    const controller = new AbortController();
    this.abortControllers.set(runId, controller);
    const timeoutSec = actor.runConfig?.timeoutSec ?? 300;
    const timeoutTimer =
      timeoutSec > 0
        ? setTimeout(() => {
            this.appendRunLogInternal(runId, 'warn', '运行超时，已终止采集').catch(
              () => {},
            );
            controller.abort();
          }, timeoutSec * 1000)
        : undefined;

    try {
      // 从 httpTemplate 或 input 构建采集配置
      const template = actor.httpTemplate || {};
      const scraperConfig = this.convertToScraperConfig(template, input);

      if (Object.keys(template).length === 0) {
        await this.finishRun(runId, 'failed', '采集配置为空', 0, datasetId);
        return;
      }

      await this.appendRunLogInternal(runId, 'info', '📋 采集配置加载完成', {
        mode: scraperConfig.mode,
        startUrl: scraperConfig.startUrls[0]?.url || scraperConfig.http.url,
        pages: scraperConfig.pagination.enabled ? `最多 ${scraperConfig.pagination.maxPages} 页` : '单页',
        maxItems: scraperConfig.advanced.maxItems,
      });

      // 截图序列号（browser 模式产出）
      let screenshotCount = 0;

      // 执行采集
      const result = await this.scraperService.execute(scraperConfig, {
        onLog: async (level, message, detail) => {
          await this.appendRunLogInternal(runId, level, message, detail);
        },
        onData: async (item) => {
          await this.datasetService.appendDatasetItem(datasetId, item, runId);
        },
        abortSignal: controller.signal,
        onScreenshot: async (buffer: Buffer) => {
          screenshotCount++;
          const key = `screenshot_${screenshotCount}`;
          await this.kvStoreService.setKvEntry({
            storeId: `kv_run_${runId}`,
            storeName: 'default',
            key,
            value: buffer.toString('base64'),
            contentType: 'image/png',
          });
          await this.appendRunLogInternal(
            runId,
            'info',
            `📸 截图已保存: kv_run_${runId}/${key}`,
          );
        },
      });

      // 更新运行结果
      const elapsedMs = Date.now() - new Date(startedAt).getTime();
      // 超时中止 → timeout；用户中止时 DB 已置 aborted，finishRun 的 aborted 优先保护会保留 aborted
      const status = controller.signal.aborted
        ? 'timeout'
        : result.success
          ? 'succeeded'
          : 'failed';
      const error = result.errors.length > 0 ? result.errors.join('; ') : undefined;

      await this.finishRun(
        runId,
        status,
        error,
        elapsedMs,
        datasetId,
      );

      this.logger.log(
        `通用采集完成: runId=${runId}, items=${result.itemsCount}, ` +
        `pages=${result.pagesCount}, duration=${result.durationMs}ms`,
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`通用采集执行失败: ${errMsg}`);
      // 超时中止 → timeout；用户中止时 DB 已置 aborted，finishRun 的 aborted 优先保护会保留 aborted
      const status = controller.signal.aborted ? 'timeout' : 'failed';
      await this.finishRun(
        runId,
        status,
        errMsg,
        Date.now() - new Date(startedAt).getTime(),
        datasetId,
      );
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      this.abortControllers.delete(runId);
    }
  }

  /**
   * 将 httpTemplate（前端 HttpConfigShape）和 input 转换为 ScraperConfig
   */
  private convertToScraperConfig(template: any, input: any): ScraperConfig {
    const safeInput = input || {};

    // 确定采集模式
    let mode: 'http' | 'html' | 'browser' | 'list-detail' = 'http';
    if (template.mode === 'list-detail') {
      mode = 'list-detail';
    } else if (template.mode === 'html' || template.mode === 'browser') {
      mode = template.mode;
    } else if (template.responseFormat === 'text' || template.responseFormat === 'raw') {
      mode = 'html';
    }

    // 构建请求配置
    const url = this.resolveTemplateVars(template.url || safeInput.url || '', safeInput);
    const headers = (template.headers || []).map((h: any) => ({
      key: h.key || '',
      value: this.resolveTemplateVars(h.value || '', safeInput),
    }));
    const queryParams = (template.queryParams || []).map((q: any) => ({
      key: q.key || '',
      value: this.resolveTemplateVars(q.value || '', safeInput),
    }));

    // 构建提取配置
    const fields = (template.extractFields || template.fields || []).length > 0
      ? (template.extractFields || template.fields || []).map((f: any) => ({
          name: f.name || f.key || 'field',
          selector: f.selector || f.path || '',
          attribute: f.attribute || (mode === 'html' ? 'text' : undefined),
          type: f.type || 'auto',
          defaultValue: f.defaultValue ?? null,
          required: f.required ?? false,
        }))
      : [];

    return {
      mode,
      startUrls: template.startUrls && template.startUrls.length > 0
        ? template.startUrls.map((u: any) => ({ url: u.url || u, label: u.label }))
        : [{ url }],
      http: {
        url,
        method: (template.method || 'GET').toUpperCase() as any,
        headers,
        queryParams,
        contentType: template.contentType || 'json',
        jsonBody: template.jsonBody || '',
        formBody: template.formBody || [],
        textBody: template.textBody || '',
        auth: {
          type: template.authType || 'none',
          bearerToken: template.bearerToken || '',
          basicUsername: template.basicUsername || '',
          basicPassword: template.basicPassword || '',
          apiKeyLocation: template.apiKeyLocation || 'header',
          apiKeyName: template.apiKeyName || '',
          apiKeyValue: template.apiKeyValue || '',
        },
        timeoutSec: template.timeoutSec || 30,
        retryCount: template.retryCount || 3,
        retryStatuses: template.retryStatuses || [500, 502, 503],
      },
      extraction: {
        type: mode === 'html' ? 'css' : template.responseFormat === 'raw' ? 'full' : 'jsonpath',
        itemSelector: template.itemSelector || '',
        fields,
      },
      pagination: {
        enabled: !!template.paginationEnabled,
        type: template.paginationType || 'nextUrl',
        nextUrlSelector: template.nextUrlPath || '',
        offsetParam: template.offsetParam || 'offset',
        offsetStart: template.offsetStart ?? 0,
        offsetStep: template.offsetStep ?? 20,
        pageParam: template.pageParam || 'page',
        pageStart: template.pageStart ?? 1,
        maxPages: template.maxPages || 10,
        cursorParam: '',
        cursorPath: '',
      },
      browser: template.steps ? { url, steps: template.steps } : undefined,
      listDetail: mode === 'list-detail' ? {
        listUrl: url,
        itemSelector: template.itemSelector || '',
        listFields: fields.map((f: any) => ({ name: f.name, selector: f.selector, attribute: f.attribute, type: f.type, defaultValue: f.defaultValue })),
        linkField: template.linkField || 'url',
        linkSelector: template.linkSelector || '',
        pagination: {
          enabled: !!template.paginationEnabled,
          type: template.paginationType || 'nextUrl',
          nextUrlSelector: template.nextUrlPath || '',
          offsetParam: template.offsetParam || 'offset',
          offsetStart: template.offsetStart ?? 0,
          offsetStep: template.offsetStep ?? 20,
          pageParam: template.pageParam || 'page',
          pageStart: template.pageStart ?? 1,
          maxPages: template.maxPages || 10,
          cursorParam: '',
          cursorPath: '',
        },
        detailFields: (template.detailFields || []).map((f: any) => ({
          name: f.name || f.key || 'detailField',
          selector: f.selector || '',
          attribute: f.attribute || 'text',
          type: f.type || 'auto',
          defaultValue: f.defaultValue ?? null,
        })),
        detailUrlPrefix: template.detailUrlPrefix || '',
        detailDelayMs: template.detailDelayMs || 1000,
        detailConcurrency: template.detailConcurrency || 2,
        maxDetailItems: template.maxDetailItems || 50,
      } : undefined,
      antiCrawl: {
        delayMinMs: template.delayMinMs ?? template.requestDelayMs ?? 1000,
        delayMaxMs: template.delayMaxMs ?? (template.requestDelayMs || 1000) * 3,
        uaPool: template.uaPool || [],
        proxyUrl: template.proxyUrl || '',
        proxyList: template.proxyList || [],
        cookieString: template.cookieString || '',
        persistCookies: template.persistCookies ?? false,
        referer: template.referer || '',
        autoReferer: template.autoReferer ?? false,
        retryOnBlock: template.retryOnBlock ?? true,
      },
      login: {
        enabled: !!template.loginEnabled,
        loginUrl: template.loginUrl || '',
        loginMethod: (template.loginMethod || 'POST') as any,
        loginBody: template.loginBody || '',
        loginContentType: (template.loginContentType || 'json') as any,
        authExtractType: (template.authExtractType || 'cookie') as any,
        authExtractPath: template.authExtractPath || '',
        authHeaderName: template.authHeaderName || '',
        tokenPrefix: template.tokenPrefix || '',
        sessionCheckUrl: template.sessionCheckUrl || '',
        sessionCheckField: template.sessionCheckField || '',
      },
      advanced: {
        maxItems: safeInput.maxItems || template.maxItems || 1000,
        requestDelayMs: safeInput.delayMs || template.requestDelayMs || 500,
        concurrentRequests: template.concurrentRequests || 3,
        saveRaw: template.saveRaw || false,
      },
    };
  }

  /** 替换字符串中的 {{variableName}} 模板变量 */
  private resolveTemplateVars(template: string, vars: Record<string, unknown>): string {
    if (!template || typeof template !== 'string') return template || '';
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      const val = vars[key];
      return val !== undefined ? String(val) : `{{${key}}}`;
    });
  }

  /** 日志总线访问 */
  getLogBus(): any {
    return {
      subscribe: (runId: string, cb: any) => logBusInstance.subscribe(runId, cb),
      subscribeStatus: (runId: string, cb: any) => logBusInstance.subscribeStatus(runId, cb),
    };
  }

  /** 计算统计 */
  async getApifyStats(): Promise<StatsResult> {
    const drizzle = await this.db.getDb();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStr = todayStart.toISOString();

    const [actorCounts, runStats, datasetStats, itemTotal, kvCount, queueStats] = await Promise.all([
      drizzle.select({
        total: count(),
        active: sql<number>`SUM(CASE WHEN status='active' THEN 1 ELSE 0 END)`,
        paused: sql<number>`SUM(CASE WHEN status='paused' THEN 1 ELSE 0 END)`,
      }).from(apifyActorTable).execute(),
      drizzle.select({
        total: count(),
        todayCount: sql<number>`SUM(CASE WHEN created_at >= ${todayStr} THEN 1 ELSE 0 END)`,
        succeeded: sql<number>`SUM(CASE WHEN status='succeeded' THEN 1 ELSE 0 END)`,
        failed: sql<number>`SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END)`,
        running: sql<number>`SUM(CASE WHEN status='running' THEN 1 ELSE 0 END)`,
        completedCount: sql<number>`SUM(CASE WHEN status IN ('succeeded','failed','aborted','timeout') THEN 1 ELSE 0 END)`,
        totalDuration: sql<number>`COALESCE(SUM(CASE WHEN status IN ('succeeded','failed','aborted','timeout') THEN duration_ms ELSE 0 END), 0)`,
      }).from(apifyRunTable).execute(),
      drizzle.select({
        total: count(),
      }).from(apifyDatasetTable).where(eq(apifyDatasetTable.cleaned, 0)).execute(),
      drizzle.select({ c: count() }).from(apifyDatasetItemTable).execute(),
      drizzle.select({ count: sql<number>`COUNT(DISTINCT id)` }).from(apifyKvStoreTable).execute(),
      drizzle.select({
        total: sql<number>`COUNT(DISTINCT id)`,
        pending: sql<number>`COALESCE(SUM(pending_request_count), 0)`,
      }).from(apifyRequestQueueTable).execute(),
    ]);

    const a = actorCounts[0] || { total: 0, active: 0, paused: 0 };
    const r = runStats[0] || { total: 0, todayCount: 0, succeeded: 0, failed: 0, running: 0, completedCount: 0, totalDuration: 0 };
    const d = datasetStats[0] || { total: 0 };
    const kv = kvCount[0] || { count: 0 };
    const q = queueStats[0] || { total: 0, pending: 0 };

    const successRate = Number(r.completedCount) > 0 ? Math.round((Number(r.succeeded) / Number(r.completedCount)) * 100) : 0;
    const avgDurationMs = Number(r.completedCount) > 0 ? Math.round(Number(r.totalDuration) / Number(r.completedCount)) : 0;

    return {
      totalActors: Number(a.total), activeActors: Number(a.active), pausedActors: Number(a.paused),
      totalRuns: Number(r.total), todayRuns: Number(r.todayCount),
      succeededRuns: Number(r.succeeded), failedRuns: Number(r.failed), runningRuns: Number(r.running),
      successRate, avgDurationMs,
      totalDatasets: Number(d.total),
      totalDatasetItems: Number(itemTotal[0]?.c ?? 0),
      totalKvStores: Number(kv.count), totalRequestQueues: Number(q.total), pendingRequests: Number(q.pending),
      totalProxies: 0, activeProxies: 0, totalSchedules: 0, activeSchedules: 0, totalWebhooks: 0, schedulerRunning: false,
    };
  }

  async getDailyRunStats(days: number = 14): Promise<{ date: string; count: number }[]> {
    const drizzle = await this.db.getDb();
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
    const dateExpr = sql<string>`substr(${apifyRunTable.created_at}, 1, 10)`;
    const rows = await drizzle
      .select({ date: dateExpr, count: count() })
      .from(apifyRunTable)
      .where(sql`${apifyRunTable.created_at} >= ${cutoff}`)
      .groupBy(dateExpr)
      .orderBy(dateExpr)
      .execute();

    const map = new Map(rows.map((r) => [r.date, Number(r.count)]));
    const result: { date: string; count: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000);
      result.push({ date: d.toISOString().slice(0, 10), count: map.get(d.toISOString().slice(0, 10)) ?? 0 });
    }
    return result;
  }

  // ==================== 映射函数 ====================

  private mapRun(r: typeof apifyRunTable.$inferSelect, actorInfo?: { name?: string; icon?: string }): RunResult {
    const status = r.status;
    const statusMsg = r.status_message || r.error ||
      (status === 'succeeded' ? '已完成' : status === 'failed' ? '运行失败' : status === 'running' ? '执行中…' : status === 'pending' ? '等待开始…' : status === 'timeout' ? '运行超时' : status === 'aborted' ? '已中止' : undefined);
    return {
      id: r.id, actorId: r.actor_id, crawlerId: r.crawler_id ?? '', runNumber: r.run_number ?? 0,
      actorName: actorInfo?.name, actorIcon: actorInfo?.icon,
      status, statusMessage: statusMsg, triggerType: r.trigger_type,
      input: safeJson(r.input, {}), output: safeJson(r.output, {}),
      startedAt: r.started_at ?? '', finishedAt: r.finished_at ?? '',
      durationMs: r.duration_ms ?? 0, runTimeSecs: r.run_time_secs ?? 0,
      memoryMb: r.memory_mb ?? 0, itemsCount: r.items_count ?? 0,
      requestsCount: r.requests_count ?? 0, retryCount: r.retry_count ?? 0,
      datasetId: r.dataset_id ?? '', kvStoreId: r.kv_store_id ?? '',
      requestQueueId: r.request_queue_id ?? '', error: r.error ?? '',
      userId: r.user_id ?? '', configSnapshot: safeJson(r.config_snapshot, {}),
      createdAt: r.created_at ?? '',
    };
  }

  private mapRawActor(r: any): any {
    return {
      id: r.id, name: r.name ?? '', description: r.description ?? '',
      tags: safeJson(r.tags, []), category: r.category as string, icon: r.icon ?? '',
      inputSchema: safeJson(r.input_schema, {}), runConfig: safeJson(r.run_config, {}),
      sourceType: r.source_type as string,
      sourceCode: '',  // 源码以文件系统为准，不再从 DB 读取
      httpTemplate: safeJson(r.http_template, {}), status: r.status as string,
      version: r.version ?? 1, defaultDatasetId: r.default_dataset_id ?? '',
      defaultKvStoreId: r.default_kv_store_id ?? '', defaultRequestQueueId: r.default_request_queue_id ?? '',
      isPublic: r.is_public === 1,
    };
  }
}
