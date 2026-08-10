/**
 * 爬虫领域服务（整站采集独立实体）
 *
 * 职责：apify_crawler CRUD / 配置校验 / 快照与 URL 队列级联清理
 * 执行编排在 RunService.executeCrawlerRun（run/run.service.ts）
 */
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count, sql, inArray } from 'drizzle-orm';
import {
  apifyCrawlerTable, apifySnapshotTable, apifySiteUrlTable, apifyRunTable, apifyParseStateTable,
  apifyAttachmentTable,
} from '../database/schema';
import { uid, now, safeJson } from '../common/utils';
import { SnapshotService } from '../snapshot/snapshot.service';
import { AuditService } from '../audit/audit.service';
import { buildDefaultParseTask } from '../crawl/crawler-migration';
import { validateParseTasks } from '../parse/parse-rules';

// ==================== 类型定义 ====================

export interface CrawlerResult {
  id: string;
  name: string;
  description: string;
  startUrls: string[];
  allowedDomains: string[];
  sitemapUrl: string;
  respectRobots: boolean;
  perHostDelayMs: number;
  maxConcurrency: number;
  maxPagesPerRun: number;
  refreshIntervalDays: number;
  timeoutSec: number;
  retry: { maxRetries: number; statusCodes: number[] };
  snapshot: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
  parseRules: unknown[];
  parseTasks: unknown[];
  categoryRules: unknown[];
  proxyUrls: string[];
  browserConfig: unknown;
  templateId: string;
  attachmentRules: unknown[];
  qualityThresholds: Record<string, unknown>;
  region: string;
  attachmentMaxMb: number;
  status: string;
  defaultDatasetId: string;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** retry/snapshot 允许部分字段（DTO 透传场景） */
export type CrawlerRetryInput = { maxRetries?: number; statusCodes?: number[] };
export type CrawlerSnapshotInput = { keepVersionsPerUrl?: number; maxAgeDays?: number; storeHeaders?: boolean };

export type CreateCrawlerInput = Partial<
  Omit<CrawlerResult, 'id' | 'createdAt' | 'updatedAt' | 'totalRuns' | 'lastRunAt' | 'lastRunStatus' | 'retry' | 'snapshot'>
> & { retry?: CrawlerRetryInput; snapshot?: CrawlerSnapshotInput; id?: string; name?: string };
export type UpdateCrawlerInput = Partial<
  Omit<CrawlerResult, 'id' | 'createdAt' | 'updatedAt' | 'totalRuns' | 'lastRunAt' | 'lastRunStatus' | 'retry' | 'snapshot'>
> & { retry?: CrawlerRetryInput; snapshot?: CrawlerSnapshotInput };

export interface CrawlerConfigLite {
  startUrls: string[];
  allowedDomains: string[];
  perHostDelayMs?: number;
  maxConcurrency?: number;
  maxPagesPerRun?: number;
  refreshIntervalDays?: number;
  timeoutSec?: number;
}

/** 校验爬虫配置，返回错误信息列表（空数组 = 通过） */
export function validateCrawlerConfig(config: CrawlerConfigLite): string[] {
  const errors: string[] = [];
  if (!config.startUrls?.length) {
    errors.push('起始 URL 必填（至少一个）');
  } else {
    for (const u of config.startUrls) {
      try {
        const parsed = new URL(u);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          errors.push(`起始 URL 协议不受支持: ${u}`);
        }
      } catch {
        errors.push(`起始 URL 非法: ${u}`);
      }
    }
  }
  if (config.perHostDelayMs !== undefined && config.perHostDelayMs < 0) errors.push('每 host 请求间隔不能为负数');
  if (config.maxConcurrency !== undefined && (config.maxConcurrency < 1 || config.maxConcurrency > 50))
    errors.push('并发数需在 1-50 之间');
  if (config.maxPagesPerRun !== undefined && config.maxPagesPerRun < 1) errors.push('单次 run 页面上限需 ≥ 1');
  if (config.refreshIntervalDays !== undefined && config.refreshIntervalDays < 1) errors.push('增量重抓周期需 ≥ 1 天');
  if (config.timeoutSec !== undefined && config.timeoutSec < 60) errors.push('run 超时需 ≥ 60 秒');
  return errors;
}

const safeArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

@Injectable()
export class CrawlerService {
  private readonly logger = new Logger(CrawlerService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly snapshotService: SnapshotService,
    private readonly auditService: AuditService,
  ) {}

  mapCrawler(row: any, totalRuns: number): CrawlerResult {
    const retry = safeJson(row.retry_config, { maxRetries: 3, statusCodes: [429, 500, 502, 503] });
    const snapshot = safeJson(row.snapshot_policy, { keepVersionsPerUrl: 3, maxAgeDays: 180, storeHeaders: true });
    return {
      id: row.id,
      name: row.name,
      description: row.description ?? '',
      startUrls: safeArray(safeJson(row.start_urls, [])),
      allowedDomains: safeArray(safeJson(row.allowed_domains, [])),
      sitemapUrl: row.sitemap_url ?? '',
      respectRobots: Number(row.respect_robots) === 1,
      perHostDelayMs: Number(row.per_host_delay_ms) || 0,
      maxConcurrency: Number(row.max_concurrency) || 0,
      maxPagesPerRun: Number(row.max_pages_per_run) || 0,
      refreshIntervalDays: Number(row.refresh_interval_days) || 0,
      timeoutSec: Number(row.timeout_sec) || 0,
      retry: {
        maxRetries: Number(retry.maxRetries) || 3,
        statusCodes: Array.isArray(retry.statusCodes) ? retry.statusCodes.map(Number).filter((n: number) => Number.isFinite(n) && n > 0) : [],
      },
      snapshot: {
        keepVersionsPerUrl: Number(snapshot.keepVersionsPerUrl) || 3,
        maxAgeDays: Number(snapshot.maxAgeDays) || 180,
        storeHeaders: snapshot.storeHeaders !== false,
      },
      parseRules: Array.isArray(safeJson(row.parse_rules, [])) ? safeJson(row.parse_rules, []) : [],
      parseTasks: Array.isArray(safeJson(row.parse_tasks, [])) ? safeJson(row.parse_tasks, []) : [],
      categoryRules: Array.isArray(safeJson(row.category_rules, [])) ? safeJson(row.category_rules, []) : [],
      proxyUrls: safeArray(safeJson(row.proxy_urls, [])),
      browserConfig: safeJson(row.browser_config, null),
      templateId: row.template_id ?? '',
      attachmentRules: Array.isArray(safeJson(row.attachment_rules, [])) ? safeJson(row.attachment_rules, []) : [],
      qualityThresholds: safeJson(row.quality_thresholds, {}),
      region: row.region ?? '',
      attachmentMaxMb: Number(row.attachment_max_mb) || 200,
      status: row.status ?? 'active',
      defaultDatasetId: row.default_dataset_id ?? '',
      totalRuns,
      lastRunAt: row.last_run_at ?? '',
      lastRunStatus: row.last_run_status ?? '',
      createdBy: row.created_by ?? 'system',
      createdAt: row.created_at,
      updatedAt: row.updated_at ?? row.created_at,
    };
  }

  async getCrawlerList(filter?: { search?: string; offset?: number; limit?: number }): Promise<CrawlerResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyCrawlerTable).$dynamic();
    const conditions: any[] = [];
    if (filter?.search) {
      conditions.push(sql`(LOWER(${apifyCrawlerTable.name}) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(${apifyCrawlerTable.description}) LIKE ${`%${filter.search.toLowerCase()}%`})`);
    }
    if (conditions.length) query = query.where(and(...conditions));
    if (filter?.offset) query = query.offset(filter.offset);
    if (filter?.limit) query = query.limit(filter.limit);
    query = query.orderBy(desc(apifyCrawlerTable.created_at));
    const rows = await query.execute();
    if (!rows.length) return [];

    // 实时聚合各 crawler 的 run 数（crawler run 的 crawler_id 关联）
    const ids = rows.map((r) => r.id);
    const counts = await drizzle
      .select({ crawlerId: apifyRunTable.crawler_id, cnt: count() })
      .from(apifyRunTable)
      .where(inArray(apifyRunTable.crawler_id, ids))
      .groupBy(apifyRunTable.crawler_id)
      .execute();
    const countMap = new Map(counts.map((c) => [c.crawlerId, Number(c.cnt)]));
    return rows.map((r) => this.mapCrawler(r, countMap.get(r.id) ?? 0));
  }

  async getCrawlerCount(filter?: { search?: string }): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (filter?.search) {
      conditions.push(sql`(LOWER(${apifyCrawlerTable.name}) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(${apifyCrawlerTable.description}) LIKE ${`%${filter.search.toLowerCase()}%`})`);
    }
    let query = drizzle.select({ count: count() }).from(apifyCrawlerTable).$dynamic();
    if (conditions.length) query = query.where(and(...conditions));
    const result = await query.execute();
    return result[0]?.count ?? 0;
  }

  async getCrawlerById(id: string): Promise<CrawlerResult | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyCrawlerTable).where(eq(apifyCrawlerTable.id, id)).execute();
    if (!rows[0]) return null;
    const [countRow] = await drizzle
      .select({ cnt: count() })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.crawler_id, id))
      .execute();
    return this.mapCrawler(rows[0], Number(countRow?.cnt) ?? 0);
  }

  async createCrawler(data: CreateCrawlerInput, userId?: string): Promise<CrawlerResult> {
    const errors = validateCrawlerConfig({
      startUrls: data.startUrls ?? [],
      allowedDomains: data.allowedDomains ?? [],
      perHostDelayMs: data.perHostDelayMs,
      maxConcurrency: data.maxConcurrency,
      maxPagesPerRun: data.maxPagesPerRun,
      refreshIntervalDays: data.refreshIntervalDays,
      timeoutSec: data.timeoutSec,
    });
    if (errors.length) throw new BadRequestException(`爬虫配置校验失败: ${errors.join('; ')}`);
    if (data.parseTasks !== undefined) {
      const taskErrors = validateParseTasks(data.parseTasks);
      if (taskErrors.length) throw new BadRequestException(`解析任务配置校验失败: ${taskErrors.join('; ')}`);
    }

    const drizzle = await this.db.getDb();
    const id = data.id ?? uid();
    const ts = now();
    void this.auditService.record({
      actor: userId || 'system',
      action: 'create',
      entityType: 'crawler',
      entityId: id,
      detail: { name: data.name || '' },
    });
    await drizzle.insert(apifyCrawlerTable).values({
      id,
      name: data.name ?? '整站采集',
      description: data.description ?? '',
      start_urls: JSON.stringify(data.startUrls ?? []),
      allowed_domains: JSON.stringify(data.allowedDomains ?? []),
      sitemap_url: data.sitemapUrl ?? '',
      respect_robots: data.respectRobots === false ? 0 : 1,
      per_host_delay_ms: data.perHostDelayMs ?? 800,
      max_concurrency: data.maxConcurrency ?? 5,
      max_pages_per_run: data.maxPagesPerRun ?? 20000,
      refresh_interval_days: data.refreshIntervalDays ?? 7,
      timeout_sec: data.timeoutSec ?? 3600,
      retry_config: data.retry ? JSON.stringify(data.retry) : '{"maxRetries":3,"statusCodes":[429,500,502,503]}',
      snapshot_policy: data.snapshot ? JSON.stringify(data.snapshot) : '{"keepVersionsPerUrl":3,"maxAgeDays":180,"storeHeaders":true}',
      parse_rules: data.parseRules ? JSON.stringify(data.parseRules) : '[]',
      parse_tasks: data.parseTasks
        ? JSON.stringify(data.parseTasks)
        : data.parseRules
          ? JSON.stringify([buildDefaultParseTask(data.parseRules)])
          : '[]',
      category_rules: data.categoryRules ? JSON.stringify(data.categoryRules) : '[]',
      proxy_urls: JSON.stringify(data.proxyUrls ?? []),
      browser_config: data.browserConfig ? JSON.stringify(data.browserConfig) : 'null',
      template_id: data.templateId ?? '',
      attachment_rules: JSON.stringify(data.attachmentRules ?? []),
      quality_thresholds: JSON.stringify(data.qualityThresholds ?? {}),
      region: data.region ?? '',
      attachment_max_mb: data.attachmentMaxMb ?? 200,
      status: data.status ?? 'active',
      created_by: data.createdBy ?? userId ?? 'system',
      created_at: ts,
      updated_at: ts,
    }).execute();
    return (await this.getCrawlerById(id))!;
  }

  async updateCrawler(id: string, data: UpdateCrawlerInput, userId?: string): Promise<CrawlerResult | null> {
    const current = await this.getCrawlerById(id);
    if (!current) return null;
    const merged = {
      ...current,
      ...data,
      startUrls: data.startUrls ?? current.startUrls,
      allowedDomains: data.allowedDomains ?? current.allowedDomains,
    };
    const errors = validateCrawlerConfig({
      startUrls: merged.startUrls,
      allowedDomains: merged.allowedDomains,
      perHostDelayMs: merged.perHostDelayMs,
      maxConcurrency: merged.maxConcurrency,
      maxPagesPerRun: merged.maxPagesPerRun,
      refreshIntervalDays: merged.refreshIntervalDays,
      timeoutSec: merged.timeoutSec,
    });
    if (errors.length) throw new BadRequestException(`爬虫配置校验失败: ${errors.join('; ')}`);

    const drizzle = await this.db.getDb();
    const values: Record<string, unknown> = { updated_at: now() };

    // parseTasks 与 parseRules 合并规则：
    // - parseTasks 提供 → 权威写入 parse_tasks，default 任务 rules 镜像回 parse_rules（旧读取方兼容）；
    //   无 default 任务 → parse_rules 清空（旧单规则集已不存在）
    // - 仅 parseRules 提供（旧客户端）→ 合并进 default 任务（无则创建），双列同写
    if (data.parseTasks !== undefined) {
      const taskErrors = validateParseTasks(data.parseTasks);
      if (taskErrors.length) throw new BadRequestException(`解析任务配置校验失败: ${taskErrors.join('; ')}`);
      const defaultTask = (data.parseTasks as any[]).find((t) => t && t.id === 'default');
      values.parse_tasks = JSON.stringify(data.parseTasks);
      values.parse_rules = defaultTask
        ? JSON.stringify(Array.isArray(defaultTask.rules) ? defaultTask.rules : [])
        : '[]';
    } else if (data.parseRules !== undefined) {
      const currentTasks = Array.isArray(current.parseTasks)
        ? (current.parseTasks as any[]).map((t) => ({ ...t }))
        : [];
      const existing = currentTasks.find((t) => t && t.id === 'default');
      if (existing) {
        existing.rules = data.parseRules;
      } else {
        currentTasks.unshift(buildDefaultParseTask(data.parseRules) as any);
      }
      values.parse_tasks = JSON.stringify(currentTasks);
      values.parse_rules = JSON.stringify(data.parseRules);
    }
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;
    if (data.startUrls !== undefined) values.start_urls = JSON.stringify(data.startUrls);
    if (data.allowedDomains !== undefined) values.allowed_domains = JSON.stringify(data.allowedDomains);
    if (data.sitemapUrl !== undefined) values.sitemap_url = data.sitemapUrl ?? '';
    if (data.respectRobots !== undefined) values.respect_robots = data.respectRobots ? 1 : 0;
    if (data.perHostDelayMs !== undefined) values.per_host_delay_ms = data.perHostDelayMs;
    if (data.maxConcurrency !== undefined) values.max_concurrency = data.maxConcurrency;
    if (data.maxPagesPerRun !== undefined) values.max_pages_per_run = data.maxPagesPerRun;
    if (data.refreshIntervalDays !== undefined) values.refresh_interval_days = data.refreshIntervalDays;
    if (data.timeoutSec !== undefined) values.timeout_sec = data.timeoutSec;
    if (data.retry !== undefined) values.retry_config = JSON.stringify(data.retry);
    if (data.snapshot !== undefined) values.snapshot_policy = JSON.stringify(data.snapshot);
    if (data.parseRules !== undefined) values.parse_rules = JSON.stringify(data.parseRules);
    if (data.categoryRules !== undefined) values.category_rules = JSON.stringify(data.categoryRules);
    if (data.proxyUrls !== undefined) values.proxy_urls = JSON.stringify(data.proxyUrls);
    if (data.browserConfig !== undefined) values.browser_config = data.browserConfig ? JSON.stringify(data.browserConfig) : 'null';
    if (data.templateId !== undefined) values.template_id = data.templateId ?? '';
    if (data.attachmentRules !== undefined) values.attachment_rules = JSON.stringify(data.attachmentRules);
    if (data.qualityThresholds !== undefined) values.quality_thresholds = JSON.stringify(data.qualityThresholds);
    if (data.region !== undefined) values.region = data.region ?? '';
    if (data.attachmentMaxMb !== undefined) values.attachment_max_mb = data.attachmentMaxMb;
    if (data.status !== undefined) values.status = data.status;
    void this.auditService.record({
      actor: userId || 'system',
      action: 'update',
      entityType: 'crawler',
      entityId: id,
      detail: { name: data.name || '' },
    });
    await drizzle.update(apifyCrawlerTable).set(values).where(eq(apifyCrawlerTable.id, id)).execute();
    return this.getCrawlerById(id);
  }

  /** 删除爬虫：级联删快照/URL 队列索引与快照文件（run/dataset 历史保留） */
  async deleteCrawler(id: string, userId?: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const existing = await this.getCrawlerById(id);
    if (!existing) return false;
    const snapshots = await drizzle
      .select({ storedPath: apifySnapshotTable.stored_path })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.site_id, id))
      .execute();
    await drizzle.delete(apifySnapshotTable).where(eq(apifySnapshotTable.site_id, id)).execute();
    await drizzle.delete(apifySiteUrlTable).where(eq(apifySiteUrlTable.site_id, id)).execute();
    await drizzle.delete(apifyParseStateTable).where(eq(apifyParseStateTable.crawler_id, id)).execute();
    await drizzle.delete(apifyAttachmentTable).where(eq(apifyAttachmentTable.crawler_id, id)).execute();
    await drizzle.delete(apifyCrawlerTable).where(eq(apifyCrawlerTable.id, id)).execute();
    void this.auditService.record({
      actor: userId || 'system',
      action: 'delete',
      entityType: 'crawler',
      entityId: id,
      detail: { name: existing.name },
    });
    // 清理快照文件（异步，失败不影响删除）
    void (async () => {
      const fs = await import('fs');
      const path = await import('path');
      for (const s of snapshots) {
        try {
          const abs = await this.snapshotService.resolveStoredPath(id, s.storedPath);
          await fs.promises.unlink(abs).catch(() => {});
          await fs.promises.rmdir(path.dirname(abs)).catch(() => {});
          await fs.promises.rmdir(path.dirname(path.dirname(abs))).catch(() => {});
        } catch { /* 单文件清理失败忽略 */ }
      }
    })();
    // 清理附件文件目录（data/attachments/<id>/，失败不影响删除）
    void (async () => {
      const fs = await import('fs');
      const path = await import('path');
      const attDir = process.env.APIFY_ATTACHMENT_DIR || path.resolve(process.cwd(), 'data', 'attachments');
      await fs.promises.rm(path.join(attDir, id), { recursive: true, force: true }).catch(() => {});
    })();
    return true;
  }
}
