/**
 * 调度领域服务
 *
 * 职责：调度 CRUD + 定时执行器
 *
 * 执行器机制：
 * - 应用启动后每分钟 tick 一次
 * - 扫描所有 enabled 的 schedule，用 cron 表达式匹配当前分钟
 * - 匹配则触发 run_actor action 执行对应 Actor
 * - 防重：同一 schedule 同一分钟只触发一次（内存 Set + 数据库 last_run_at 兜底）
 */

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, desc, count } from 'drizzle-orm';

import { apifyScheduleTable } from '../database/schema';
import { uid, now, safeJson } from '../common/utils';
import { parseCron, cronMatches, nextCronRun } from '../common/cron';
import { RunService } from '../run/run.service';
import { DatasetService } from '../datasets/datasets.service';

@Injectable()
export class ScheduleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduleService.name);

  /** 调度循环定时器 */
  private ticker: NodeJS.Timeout | null = null;
  private running = false;
  /** 已触发的 (scheduleId: 分钟戳) 防重 */
  private firedAt = new Map<string, string>();

  /** 每日清理日期标记（跨天只执行一次） */
  private lastCleanupDate = '';

  constructor(
    private readonly db: DatabaseService,
    private readonly runService: RunService,
    private readonly datasetService: DatasetService,
  ) {}

  async getScheduleList(filter?: {
    offset?: number;
    limit?: number;
  }): Promise<any[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyScheduleTable)
      .orderBy(desc(apifyScheduleTable.created_at))
      .limit(filter?.limit ?? 50)
      .offset(filter?.offset ?? 0)
      .execute();
    return rows.map((r) => this.mapSchedule(r));
  }

  async getScheduleCount(): Promise<number> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ count: count() })
      .from(apifyScheduleTable)
      .execute();
    return rows[0]?.count ?? 0;
  }

  async createSchedule(data: any): Promise<any> {
    const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    const cron = data.cronExpression ?? '';
    const parsed = parseCron(cron);
    const nextRun = parsed ? nextCronRun(parsed) : null;
    await drizzle
      .insert(apifyScheduleTable)
      .values({
        id,
        name: data.name ?? '',
        description: data.description ?? '',
        cron_expression: cron,
        timezone: data.timezone ?? 'UTC',
        is_enabled: data.isEnabled !== false ? 1 : 0,
        is_exclusive: data.isExclusive ? 1 : 0,
        actions: JSON.stringify(data.actions ?? (data.actorId ? [{
          type: 'run_actor',
          actorId: data.actorId,
          input: data.input ?? {},
        }] : [])),
        last_run_at: data.lastRunAt ?? '',
        next_run_at: data.nextRunAt ?? (nextRun ? nextRun.toISOString() : ''),
        created_by: data.createdBy ?? '',
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return this.getScheduleById(id);
  }

  async getScheduleById(id: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyScheduleTable)
      .where(eq(apifyScheduleTable.id, id))
      .execute();
    return rows[0] ? this.mapSchedule(rows[0]) : null;
  }

  async updateSchedule(id: string, data: any): Promise<any> {
    const existing = await this.getScheduleById(id);
    if (!existing) return null;
    const drizzle = await this.db.getDb();
    const values: Record<string, unknown> = { updated_at: now() };
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;
    if (data.cronExpression !== undefined)
      values.cron_expression = data.cronExpression;
    if (data.timezone !== undefined) values.timezone = data.timezone;
    if (data.isEnabled !== undefined)
      values.is_enabled = data.isEnabled ? 1 : 0;
    if (data.isExclusive !== undefined)
      values.is_exclusive = data.isExclusive ? 1 : 0;
    if (data.actions !== undefined)
      values.actions = JSON.stringify(data.actions);
    if (data.actorId !== undefined || data.input !== undefined) {
      const currentActions = safeJson<any>(
        existing.actions ?? '[]',
        [],
      );
      const nonRunActions = (Array.isArray(currentActions) ? currentActions : []).filter(
        (a: any) => a?.type !== 'run_actor',
      );
      nonRunActions.push({
        type: 'run_actor',
        actorId: data.actorId ?? existing.actorId ?? '',
        input: data.input ?? existing.input ?? {},
      });
      values.actions = JSON.stringify(nonRunActions);
    }
    if (data.lastRunAt !== undefined) values.last_run_at = data.lastRunAt;
    if (data.nextRunAt !== undefined) values.next_run_at = data.nextRunAt;
    await drizzle
      .update(apifyScheduleTable)
      .set(values)
      .where(eq(apifyScheduleTable.id, id))
      .execute();
    return this.getScheduleById(id);
  }

  async deleteSchedule(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .delete(apifyScheduleTable)
      .where(eq(apifyScheduleTable.id, id))
      .execute();
    return true;
  }

  // ==================== 调度执行器 ====================

  async onModuleInit(): Promise<void> {
    this.startScheduler();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopScheduler();
  }

  /** 启动调度循环（每分钟 tick） */
  startScheduler(): void {
    if (this.ticker) return;
    this.running = true;
    this.logger.log('调度执行器已启动（每分钟检查一次）');
    // 先立即跑一次，再进入周期
    this.tick().catch((err) =>
      this.logger.error(`调度 tick 执行失败: ${err?.message ?? err}`),
    );
    this.ticker = setInterval(() => {
      this.tick().catch((err) =>
        this.logger.error(`调度 tick 执行失败: ${err?.message ?? err}`),
      );
    }, 60_000);
  }

  /** 停止调度循环 */
  stopScheduler(): void {
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
    this.running = false;
    this.logger.log('调度执行器已停止');
  }

  /** 每日一次：清理过期已删除的数据集（默认保留 30 天） */
  private async runDailyCleanup(): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    if (this.lastCleanupDate === today) return;
    this.lastCleanupDate = today;
    try {
      const retentionDays = Number(process.env.DATASET_RETENTION_DAYS) || 30;
      const cleaned = await this.datasetService.cleanExpiredDatasets(retentionDays);
      if (cleaned > 0) this.logger.log(`每日清理完成: 删除 ${cleaned} 个过期数据集`);
    } catch (err: any) {
      this.logger.error(`每日清理失败: ${err?.message ?? err}`);
    }
  }

  /** 单次 tick：扫描并触发匹配的 schedule */
  private async tick(): Promise<void> {
    await this.runDailyCleanup();
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyScheduleTable)
      .where(eq(apifyScheduleTable.is_enabled, 1))
      .execute();

    const minuteKey = new Date().toISOString().slice(0, 16);
    for (const row of rows) {
      const cron = row.cron_expression ?? '';
      const parsed = parseCron(cron);
      if (!parsed) continue;

      const nowDate = new Date();
      if (!cronMatches(parsed, nowDate)) continue;

      // 防重：同一 schedule 同一分钟不重复触发
      if (this.firedAt.get(row.id) === minuteKey) continue;

      const actions = safeJson<any[]>(row.actions, []);
      const runAction = actions.find((a: any) => a?.type === 'run_actor');
      const runCrawlerAction = actions.find((a: any) => a?.type === 'run_crawler');
      if (!runAction?.actorId && !runCrawlerAction?.crawlerId) continue;

      this.firedAt.set(row.id, minuteKey);
      // 防止内存无限增长：超过 500 条清理旧记录
      if (this.firedAt.size > 500) {
        const oldest = this.firedAt.keys().next().value;
        if (oldest) this.firedAt.delete(oldest);
      }

      const ts = now();
      const nextRun = nextCronRun(parsed, nowDate);
      this.logger.log(
        `⏰ 调度触发: ${row.name} (${row.id}) → ${runCrawlerAction ? `crawler ${runCrawlerAction.crawlerId}` : `actor ${runAction.actorId}`}, cron=${cron}`,
      );
      try {
        const runId = runCrawlerAction
          ? await this.runService.executeCrawlerRun(
              runCrawlerAction.crawlerId,
              runCrawlerAction.input ?? {},
              'schedule',
              row.created_by || undefined,
            )
          : await this.runService.executeActor(
              runAction.actorId,
              runAction.input ?? {},
              'schedule',
              row.created_by || undefined,
            );
        this.logger.log(`调度触发成功: runId=${runId}`);
      } catch (err: any) {
        this.logger.error(`调度触发失败: ${row.id}, ${err?.message ?? err}`);
      }
      await drizzle
        .update(apifyScheduleTable)
        .set({
          last_run_at: ts,
          next_run_at: nextRun ? nextRun.toISOString() : row.next_run_at,
          updated_at: ts,
        })
        .where(eq(apifyScheduleTable.id, row.id))
        .execute();
    }
  }

  isSchedulerRunning(): boolean {
    return this.running;
  }

  private mapSchedule(r: any): any {
    const actions = safeJson<any>(r.actions, []);
    const runAction = Array.isArray(actions) ? actions.find((a: any) => a?.type === 'run_actor') : null;
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      cronExpression: r.cron_expression ?? '',
      timezone: r.timezone ?? 'UTC',
      isEnabled: r.is_enabled === 1,
      isExclusive: r.is_exclusive === 1,
      actorId: runAction?.actorId ?? '',
      input: runAction?.input ?? {},
      actions,
      lastRunAt: r.last_run_at ?? '',
      nextRunAt: r.next_run_at ?? '',
      createdBy: r.created_by ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}
