/**
 * Run 领域服务
 *
 * 职责：运行记录 CRUD / Actor 执行 / 日志管理 / 日志流
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, asc, sql, count } from 'drizzle-orm';
import { ScraperService } from '../scraper/scraper.service';
import type { ScraperConfig } from '../scraper/scraper.dtos';
import * as jwt from 'jsonwebtoken';

import {
  apifyRunTable,
  apifyRunLogTable,
  apifyActorTable,
  apifyDatasetTable,
  apifyKvStoreTable,
  apifyRequestQueueTable,
  apifyRequestQueueItemTable,
} from '../database/schema';
import { LogBus, logBusInstance } from '../common/logbus';
import { uid, now, safeJson } from '../common/utils';
import { DatasetService } from '../datasets/datasets.service';
import { KvStoreService } from '../kv-stores/kv-stores.service';
import { RequestQueueService } from '../request-queues/request-queues.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { generatePackageJson } from '../workspace/package-gen';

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
  private readonly concurrencyMap = new Map<string, number>();
  private readonly MAX_CONCURRENCY = 3;
  private readonly CONCURRENCY_POLL_MS = 500;

  constructor(
    private readonly db: DatabaseService,
    private readonly datasetService: DatasetService,
    private readonly kvStoreService: KvStoreService,
    private readonly requestQueueService: RequestQueueService,
    private readonly workspaceService: WorkspaceService,
    private readonly scraperService: ScraperService,
  ) {}

  /** 获取并发执行槽位，超限时等待 */
  private async acquireConcurrencySlot(actorId: string): Promise<void> {
    while ((this.concurrencyMap.get(actorId) || 0) >= this.MAX_CONCURRENCY) {
      await new Promise((r) => setTimeout(r, this.CONCURRENCY_POLL_MS));
    }
    this.concurrencyMap.set(
      actorId,
      (this.concurrencyMap.get(actorId) || 0) + 1,
    );
  }

  /** 释放并发执行槽位 */
  private releaseConcurrencySlot(actorId: string): void {
    const c = this.concurrencyMap.get(actorId) || 1;
    if (c <= 1) this.concurrencyMap.delete(actorId);
    else this.concurrencyMap.set(actorId, c - 1);
  }

  // ==================== CRUD ====================

  async getRunList(filter?: {
    actorId?: string;
    status?: string;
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
    if (filter?.status)
      conditions.push(eq(apifyRunTable.status, filter.status));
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
      })
      .from(apifyRunTable)
      .leftJoin(apifyActorTable, eq(apifyRunTable.actor_id, apifyActorTable.id))
      .where(and(...conditions))
      .orderBy(desc(apifyRunTable.created_at))
      .limit(filter?.limit ?? 50)
      .offset(filter?.offset ?? 0)
      .execute();

    return rows.map((r) =>
      this.mapRun(r.run, {
        name: r.actorName ?? undefined,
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
      })
      .from(apifyRunTable)
      .leftJoin(apifyActorTable, eq(apifyRunTable.actor_id, apifyActorTable.id))
      .where(and(...conditions))
      .execute();
    return rows[0]
      ? this.mapRun(rows[0].run, {
          name: rows[0].actorName ?? undefined,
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
      const kvItems = await this.kvStoreService
        .getKvStoreList(run.actorId)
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

  async abortRun(
    id: string,
    userFilter?: UserFilter,
  ): Promise<RunResult | null> {
    const drizzle = await this.db.getDb();
    const run = await this.getRunById(id, userFilter);
    if (!run || (run.status !== 'running' && run.status !== 'pending'))
      return run;
    const ts = now();
    await drizzle
      .update(apifyRunTable)
      .set({
        status: 'aborted',
        finished_at: ts,
        error: 'Aborted by user',
      })
      .where(eq(apifyRunTable.id, id))
      .execute();
    try {
      logBusInstance.publishStatus(id, 'aborted', { error: 'Aborted by user' });
    } catch {
      this.logger.warn(`LogBus 推送中止状态失败: runId=${id}`);
    }
    return this.getRunById(id);
  }

  async deleteRun(id: string, userFilter?: UserFilter): Promise<boolean> {
    const drizzle = await this.db.getDb();
    if (userFilter) {
      const run = await this.getRunById(id, userFilter);
      if (!run) return false;
    }

    // 级联删除关联的运行日志
    await drizzle
      .delete(apifyRunLogTable)
      .where(eq(apifyRunLogTable.run_id, id))
      .execute();

    await drizzle
      .delete(apifyRunTable)
      .where(eq(apifyRunTable.id, id))
      .execute();
    return true;
  }

  async getRunCount(filter?: {
    actorId?: string;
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
    const drizzle = await this.db.getDb();
    const ts = now();
    await drizzle
      .update(apifyRunTable)
      .set({
        status: 'aborted',
        finished_at: ts,
        error: '手动中止',
      })
      .where(eq(apifyRunTable.id, runId))
      .execute();
    try {
      logBusInstance.publishStatus(runId, 'aborted', { error: '手动中止' });
      await this.appendRunLogInternal(runId, 'warn', '执行已被手动中止');
    } catch {
      this.logger.warn(`LogBus 推送中止状态失败: runId=${runId}`);
    }
    return { id: runId, status: 'aborted' };
  }

  async executeActor(
    actorId: string,
    input?: any,
    triggerType?: string,
    userId?: string,
  ): Promise<string> {
    this.logger.log(
      `执行 Actor: actorId=${actorId}, triggerType=${triggerType}`,
    );

    await this.acquireConcurrencySlot(actorId);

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

    // 1. 确定 Dataset
    let datasetId = actorJson.defaultDatasetId;
    if (datasetId) {
      const existing = await drizzle
        .select()
        .from(apifyDatasetTable)
        .where(eq(apifyDatasetTable.id, datasetId))
        .execute();
      if (!existing[0] || existing[0].cleaned) datasetId = '';
    }
    if (!datasetId) {
      datasetId = uid();
      await drizzle
        .insert(apifyDatasetTable)
        .values({
          id: datasetId,
          name: `results-${actorJson.name || id}`,
          actor_id: actorId,
          run_id: id,
          item_count: 0,
          cleaned: 0,
          created_at: ts,
        })
        .execute();
      await drizzle
        .update(apifyActorTable)
        .set({
          default_dataset_id: datasetId,
          updated_at: ts,
        })
        .where(eq(apifyActorTable.id, actorId))
        .execute();
    }

    // 2. 确定 KV Store
    let kvStoreId = actorJson.defaultKvStoreId;
    if (!kvStoreId) {
      kvStoreId = uid();
      await drizzle
        .insert(apifyKvStoreTable)
        .values({
          id: kvStoreId,
          name: `kv-${actorJson.name || id}`,
          actor_id: actorId,
          key: '_meta',
          value: '{}',
          content_type: 'json',
          created_at: ts,
          updated_at: ts,
        })
        .execute();
      await drizzle
        .update(apifyActorTable)
        .set({
          default_kv_store_id: kvStoreId,
          updated_at: ts,
        })
        .where(eq(apifyActorTable.id, actorId))
        .execute();
    }

    // 3. 确定 Request Queue
    let requestQueueId = actorJson.defaultRequestQueueId;
    if (!requestQueueId) {
      requestQueueId = uid();
      await drizzle
        .insert(apifyRequestQueueTable)
        .values({
          id: requestQueueId,
          name: `queue-${actorJson.name || id}`,
          actor_id: actorId,
          run_id: id,
          total_request_count: 0,
          handled_request_count: 0,
          pending_request_count: 0,
          created_at: ts,
          updated_at: ts,
        })
        .execute();
      await drizzle
        .update(apifyActorTable)
        .set({
          default_request_queue_id: requestQueueId,
          updated_at: ts,
        })
        .where(eq(apifyActorTable.id, actorId))
        .execute();
    }

    // 4. 创建运行记录
    await drizzle
      .insert(apifyRunTable)
      .values({
        id,
        actor_id: actorId,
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
      ['http', 'html', 'browser', 'crawlee', 'cheerio', 'list-detail'].includes(actorJson.sourceType) &&
      actorJson.httpTemplate &&
      Object.keys(actorJson.httpTemplate).length > 0;

    if (isScraperMode) {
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
  ): Promise<void> {
    const { spawn } = await import('child_process');
    const path = await import('path');
    const fs = await import('fs');
    const root = await this.workspaceService.getWorkspacePath(actor.id);

    // 确保工作区文件完整
    await this.workspaceService.ensureWorkspace(actor.id);
    await this.workspaceService.syncSdk(actor.id);
    const mainJs = path.join(root, 'src', 'main.js');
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

    // 自动生成 package.json（如果缺失但源码使用了 ESM）
    const pkgPath = path.join(root, 'package.json');
    if (!fs.existsSync(pkgPath) && mainJsContent) {
      const hasEsmSyntax =
        /\bimport\s+/.test(mainJsContent) ||
        /\bexport\s+/.test(mainJsContent) ||
        /\bawait\b/.test(mainJsContent);

      if (hasEsmSyntax) {
        const newPkg = generatePackageJson(null, mainJsContent, actor.id);
        if (newPkg) {
          try {
            await fs.promises.writeFile(pkgPath, JSON.stringify(newPkg, null, 2) + '\n', 'utf-8');
            this.logger.log(`已自动创建 package.json (${Object.keys(newPkg.dependencies || {}).length} 个依赖)`);
          } catch (err: any) {
            this.logger.warn(`自动创建 package.json 失败: ${err.message}`);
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

    // 生成 API Token — 短时效 JWT，供 Actor 调用宿主 REST API
    const JWT_SECRET = process.env.JWT_SECRET;
    const actorToken = JWT_SECRET
      ? jwt.sign(
          { userId: 'actor', username: 'actor-runner', role: 'admin' },
          JWT_SECRET,
          { expiresIn: '1h' },
        )
      : '';

    const API_PORT = process.env.PORT || '3002';

    const env: Record<string, string> = {
      ACTOR_API_BASE_URL: `http://127.0.0.1:${API_PORT}`,
      ACTOR_API_TOKEN: actorToken,
      ACTOR_INPUT: JSON.stringify(input),
      ACTOR_RUN_ID: runId,
      ACTOR_DATASET_ID: datasetId,
      ACTOR_DEFAULT_KV_STORE_ID: kvStoreId || actor.defaultKvStoreId || '',
      ACTOR_DEFAULT_REQUEST_QUEUE_ID:
        requestQueueId || actor.defaultRequestQueueId || '',
      PATH: process.env.PATH || '',
      HOME: process.env.HOME || '',
      USER: process.env.USER || '',
      NODE_ENV: process.env.NODE_ENV || 'production',
      NODE_PATH: path.join(root, 'node_modules'),
    };

    const child = spawn('node', [mainJs], {
      cwd: root,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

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
      await this.finishRun(
        runId,
        status,
        error,
        durationMs ?? 0,
        datasetId,
      );
    };

    const finishDelay = setTimeout(() => {
      child.kill('SIGTERM');
      this.appendRunLogInternal(runId, 'warn', '运行超时，已终止').catch(
        () => {},
      );
      doFinish(
        'timeout',
        '运行超时',
        Date.now() - new Date(startedAt).getTime(),
      );
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split('\n');
      stdoutBuffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        // __DATA__ → 已迁移到 HTTP API（actor-kit.mjs 改用 POST /api/datasets/:id/items）
        if (trimmed.startsWith('__DATA__')) {
          continue;
        }

        // __ERROR__ → 致命错误
        if (trimmed.startsWith('__ERROR__')) {
          const errMsg = trimmed.slice(9);
          this.appendRunLogInternal(runId, 'error', errMsg);
          continue;
        }

        const level = trimmed.startsWith('[warn]')
          ? 'warn'
          : trimmed.startsWith('[error]')
            ? 'error'
            : trimmed.startsWith('[debug]')
              ? 'debug'
              : 'info';
        const message = trimmed.replace(/^\[(log|warn|error|debug)\]\s*/, '');
        this.appendRunLogInternal(runId, level, message);
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString();
      const lines = stderrBuffer.split('\n');
      stderrBuffer = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (t) this.appendRunLogInternal(runId, 'error', t);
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
    const updateData: Record<string, unknown> = {
      status,
      finished_at: ts,
      updated_at: ts,
      duration_ms: durationMs || 0,
      run_time_secs: Math.round((durationMs || 0) / 1000),
      error: error || '',
    };
    if (datasetId) updateData.dataset_id = datasetId;
    await drizzle
      .update(apifyRunTable)
      .set(updateData)
      .where(eq(apifyRunTable.id, runId))
      .execute();

    const runRows = await drizzle
      .select({ actorId: apifyRunTable.actor_id })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.id, runId))
      .limit(1)
      .execute();
    if (runRows[0]) {
      await drizzle
        .update(apifyActorTable)
        .set({
          last_run_at: ts,
          last_run_status: status,
          updated_at: ts,
        })
        .where(eq(apifyActorTable.id, runRows[0].actorId))
        .execute();
    }

    await this.appendRunLogInternal(
      runId,
      'info',
      `运行${status === 'succeeded' ? '成功' : status === 'failed' ? '失败' : status}`,
    );
    logBusInstance.publishStatus(runId, status, {
      runId,
      finishedAt: ts,
      error,
    });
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

      // 执行采集
      const result = await this.scraperService.execute(scraperConfig, {
        onLog: async (level, message, detail) => {
          await this.appendRunLogInternal(runId, level, message, detail);
        },
        onData: async (item) => {
          await this.datasetService.appendDatasetItem(datasetId, item, runId);
        },
      });

      // 更新运行结果
      const elapsedMs = Date.now() - new Date(startedAt).getTime();
      const status = result.success ? 'succeeded' : 'failed';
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
      await this.finishRun(
        runId,
        'failed',
        errMsg,
        Date.now() - new Date(startedAt).getTime(),
        datasetId,
      );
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

    const [actorCounts, runStats, datasetStats, kvCount, queueStats] = await Promise.all([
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
        totalItems: sql<number>`COALESCE(SUM(item_count), 0)`,
      }).from(apifyDatasetTable).where(eq(apifyDatasetTable.cleaned, 0)).execute(),
      drizzle.select({ count: sql<number>`COUNT(DISTINCT id)` }).from(apifyKvStoreTable).execute(),
      drizzle.select({
        total: sql<number>`COUNT(DISTINCT id)`,
        pending: sql<number>`SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END)`,
      }).from(apifyRequestQueueTable).execute(),
    ]);

    const a = actorCounts[0] || { total: 0, active: 0, paused: 0 };
    const r = runStats[0] || { total: 0, todayCount: 0, succeeded: 0, failed: 0, running: 0, completedCount: 0, totalDuration: 0 };
    const d = datasetStats[0] || { total: 0, totalItems: 0 };
    const kv = kvCount[0] || { count: 0 };
    const q = queueStats[0] || { total: 0, pending: 0 };

    const successRate = Number(r.completedCount) > 0 ? Math.round((Number(r.succeeded) / Number(r.completedCount)) * 100) : 0;
    const avgDurationMs = Number(r.completedCount) > 0 ? Math.round(Number(r.totalDuration) / Number(r.completedCount)) : 0;

    return {
      totalActors: Number(a.total), activeActors: Number(a.active), pausedActors: Number(a.paused),
      totalRuns: Number(r.total), todayRuns: Number(r.todayCount),
      succeededRuns: Number(r.succeeded), failedRuns: Number(r.failed), runningRuns: Number(r.running),
      successRate, avgDurationMs,
      totalDatasets: Number(d.total), totalDatasetItems: Number(d.totalItems),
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
      (status === 'succeeded' ? '已完成' : status === 'failed' ? '运行失败' : status === 'running' ? '执行中…' : status === 'pending' ? '等待开始…' : undefined);
    return {
      id: r.id, actorId: r.actor_id, runNumber: r.run_number ?? 0,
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
