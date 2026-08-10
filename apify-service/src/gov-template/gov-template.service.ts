/**
 * 政务平台：场景模板服务（配置中心）
 *
 * 职责：内置模板种子（onModuleInit 幂等写入）、模板列表/查询、
 * 模板实例化（选场景 + 填域名 → 生成 crawler + 预置解析任务 + 附件规则 + 质检阈值）。
 */
import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { govTemplateTable } from '../database/schema';
import { eq } from 'drizzle-orm';
import { uid, now, safeJson } from '../common/utils';
import { CrawlerService, CrawlerResult, UpdateCrawlerInput } from '../crawler/crawler.service';
import { BUILTIN_TEMPLATES, normalizeSiteDomain, GovTemplateConfig } from './templates';
import { isGovScenarioId, GovScenarioId } from './scenarios';
import * as YAML from 'yaml';

export interface GovTemplateRow {
  id: string;
  name: string;
  description: string;
  scenario: GovScenarioId;
  config: GovTemplateConfig;
  builtin: boolean;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class GovTemplateService implements OnModuleInit {
  private readonly logger = new Logger(GovTemplateService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly crawlerService: CrawlerService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seedBuiltins();
  }

  /** 内置模板幂等种子（INSERT OR IGNORE，用户改动不覆盖） */
  async seedBuiltins(): Promise<void> {
    const drizzle = await this.db.getDb();
    const ts = now();
    for (const tpl of BUILTIN_TEMPLATES) {
      await drizzle
        .insert(govTemplateTable)
        .values({
          id: tpl.id,
          name: tpl.name,
          description: tpl.description,
          scenario: tpl.scenario,
          config: JSON.stringify(tpl.config),
          builtin: 1,
          enabled: 1,
          created_at: ts,
          updated_at: ts,
        })
        .onConflictDoNothing()
        .execute();
    }
  }

  private mapRow(row: any): GovTemplateRow {
    return {
      id: row.id,
      name: row.name,
      description: row.description ?? '',
      scenario: isGovScenarioId(row.scenario) ? row.scenario : 'announcement',
      config: safeJson<GovTemplateConfig>(row.config, {} as GovTemplateConfig),
      builtin: Number(row.builtin) === 1,
      enabled: Number(row.enabled) === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at ?? row.created_at,
    };
  }

  async list(): Promise<GovTemplateRow[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(govTemplateTable).orderBy(govTemplateTable.id).execute();
    return rows.map((r) => this.mapRow(r));
  }

  async getTemplate(id: string): Promise<GovTemplateRow | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(govTemplateTable).where(eq(govTemplateTable.id, id)).execute();
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  /** 实例化：选场景模板 + 填域名 → 创建 crawler（含预置解析任务/附件规则/质检阈值） */
  async instantiate(templateId: string, dto: { domain: string; name?: string; description?: string }): Promise<CrawlerResult> {
    const tpl = await this.getTemplate(templateId);
    if (!tpl) throw new BadRequestException(`模板不存在: ${templateId}`);
    if (!tpl.enabled) throw new BadRequestException(`模板已停用: ${templateId}`);

    let normalized: { host: string; url: string };
    try {
      normalized = normalizeSiteDomain(dto.domain);
    } catch {
      throw new BadRequestException('域名非法，示例: czggzy.czs.gov.cn 或 https://xx.gov.cn/zwgk/');
    }

    const cfg = tpl.config;
    return this.crawlerService.createCrawler(
      {
        name: dto.name?.trim() || `${tpl.name}·${normalized.host}`,
        description: dto.description?.trim() || `${tpl.name}（模板实例化，${normalized.host}）`,
        startUrls: [normalized.url],
        allowedDomains: [normalized.host],
        perHostDelayMs: cfg.crawler.perHostDelayMs,
        maxConcurrency: cfg.crawler.maxConcurrency,
        maxPagesPerRun: cfg.crawler.maxPagesPerRun,
        refreshIntervalDays: cfg.crawler.refreshIntervalDays,
        respectRobots: cfg.crawler.respectRobots,
        snapshot: cfg.crawler.snapshot,
        browserConfig: cfg.crawler.browserConfig,
        parseTasks: cfg.suggestedTasks.map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description ?? '',
          enabled: true,
          rules: t.rules,
        })),
        templateId: tpl.id,
        attachmentRules: cfg.attachmentRules,
        // interface 无索引签名，展开为对象字面量以匹配 Record<string, unknown>
        qualityThresholds: { ...cfg.qualityThresholds },
      },
      'gov-template',
    );
  }

  /** 导出站点配置 YAML（配置中心快照，含模板溯源/解析任务/附件规则/质检阈值） */
  async exportSiteYaml(crawlerId: string): Promise<string> {
    const crawler = await this.crawlerService.getCrawlerById(crawlerId);
    if (!crawler) throw new BadRequestException(`爬虫不存在: ${crawlerId}`);
    return YAML.stringify({
      templateId: crawler.templateId || undefined,
      name: crawler.name,
      description: crawler.description,
      startUrls: crawler.startUrls,
      allowedDomains: crawler.allowedDomains,
      sitemapUrl: crawler.sitemapUrl || undefined,
      respectRobots: crawler.respectRobots,
      perHostDelayMs: crawler.perHostDelayMs,
      maxConcurrency: crawler.maxConcurrency,
      maxPagesPerRun: crawler.maxPagesPerRun,
      refreshIntervalDays: crawler.refreshIntervalDays,
      timeoutSec: crawler.timeoutSec,
      retry: crawler.retry,
      snapshot: crawler.snapshot,
      parseTasks: crawler.parseTasks,
      categoryRules: crawler.categoryRules,
      attachmentRules: crawler.attachmentRules,
      qualityThresholds: crawler.qualityThresholds,
      browserConfig: crawler.browserConfig ?? undefined,
    });
  }

  /** 导入站点配置 YAML（部分更新，仅认已知键，未知键忽略） */
  async importSiteYaml(crawlerId: string, yamlText: string): Promise<CrawlerResult | null> {
    const crawler = await this.crawlerService.getCrawlerById(crawlerId);
    if (!crawler) throw new BadRequestException(`爬虫不存在: ${crawlerId}`);
    let parsed: Record<string, unknown>;
    try {
      const raw = YAML.parse(yamlText);
      if (!raw || typeof raw !== 'object') throw new Error('not object');
      parsed = raw as Record<string, unknown>;
    } catch {
      throw new BadRequestException('YAML 解析失败（需为对象）');
    }
    const update: UpdateCrawlerInput = {};
    const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
    const arr = (v: unknown): unknown[] | undefined => (Array.isArray(v) ? v : undefined);
    const obj = (v: unknown): Record<string, unknown> | undefined =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
    if (str(parsed.name) !== undefined) update.name = parsed.name as string;
    if (str(parsed.description) !== undefined) update.description = parsed.description as string;
    if (arr(parsed.startUrls) !== undefined) update.startUrls = parsed.startUrls as string[];
    if (arr(parsed.allowedDomains) !== undefined) update.allowedDomains = parsed.allowedDomains as string[];
    if (str(parsed.sitemapUrl) !== undefined) update.sitemapUrl = parsed.sitemapUrl as string;
    if (typeof parsed.respectRobots === 'boolean') update.respectRobots = parsed.respectRobots;
    if (typeof parsed.perHostDelayMs === 'number') update.perHostDelayMs = parsed.perHostDelayMs;
    if (typeof parsed.maxConcurrency === 'number') update.maxConcurrency = parsed.maxConcurrency;
    if (typeof parsed.maxPagesPerRun === 'number') update.maxPagesPerRun = parsed.maxPagesPerRun;
    if (typeof parsed.refreshIntervalDays === 'number') update.refreshIntervalDays = parsed.refreshIntervalDays;
    if (typeof parsed.timeoutSec === 'number') update.timeoutSec = parsed.timeoutSec;
    if (obj(parsed.retry) !== undefined) update.retry = parsed.retry as UpdateCrawlerInput['retry'];
    if (obj(parsed.snapshot) !== undefined) update.snapshot = parsed.snapshot as UpdateCrawlerInput['snapshot'];
    const t = arr(parsed.parseTasks); if (t !== undefined) update.parseTasks = t;
    const cr = arr(parsed.categoryRules); if (cr !== undefined) update.categoryRules = cr;
    const ar = arr(parsed.attachmentRules); if (ar !== undefined) update.attachmentRules = ar;
    const qt = obj(parsed.qualityThresholds); if (qt !== undefined) update.qualityThresholds = qt;
    const bc = obj(parsed.browserConfig); if (bc !== undefined) update.browserConfig = bc;
    if (str(parsed.templateId) !== undefined) update.templateId = parsed.templateId as string;
    return this.crawlerService.updateCrawler(crawlerId, update, 'gov-template');
  }

  /** 新建自定义模板（预留：内置模板不可删，自定义可增删） */
  async createTemplate(data: { id?: string; name: string; description?: string; scenario: string; config: GovTemplateConfig }): Promise<GovTemplateRow> {
    if (!isGovScenarioId(data.scenario)) throw new BadRequestException(`场景非法: ${data.scenario}`);
    const drizzle = await this.db.getDb();
    const id = data.id ?? uid();
    const ts = now();
    await drizzle
      .insert(govTemplateTable)
      .values({
        id,
        name: data.name,
        description: data.description ?? '',
        scenario: data.scenario,
        config: JSON.stringify(data.config ?? {}),
        builtin: 0,
        enabled: 1,
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return (await this.getTemplate(id))!;
  }
}
