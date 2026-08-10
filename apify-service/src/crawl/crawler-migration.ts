/**
 * site 模式 Actor → 独立爬虫实体（apify_crawler）迁移映射（纯函数）
 *
 * 幂等迁移在 database.service.ts 启动时执行；本文件只做行映射，便于单测。
 * crawler.id 沿用原 actor.id：快照文件目录 data/snapshots/<siteId>/、
 * apify_site_url/apify_snapshot.site_id 存量数据、固定解析 dataset 名
 * results-<actorId> 全部零迁移。
 */
import { createDefaultSiteConfig, parseSiteConfig, SiteConfig } from './site-config';

export interface SiteActorRow {
  id: string;
  name: string;
  description: string;
  httpTemplate: string;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrawlerInsertRow {
  id: string;
  name: string;
  description: string;
  startUrls: string;
  allowedDomains: string;
  sitemapUrl: string;
  respectRobots: number;
  perHostDelayMs: number;
  maxConcurrency: number;
  maxPagesPerRun: number;
  refreshIntervalDays: number;
  timeoutSec: number;
  retryConfig: string;
  snapshotPolicy: string;
  parseRules: string;
  proxyUrls: string;
  browserConfig: string;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const json = (v: unknown): string => (v === undefined || v === null ? '' : JSON.stringify(v));

/** 解析 http_template JSON 并提取 parseRules（容错） */
function extractParseRules(httpTemplate: string): unknown[] {
  try {
    const raw = JSON.parse(httpTemplate || '{}') as Record<string, any>;
    return Array.isArray(raw.parseRules) ? raw.parseRules : [];
  } catch {
    return [];
  }
}

/** site actor 行 → crawler 插入行（无副作用） */
export function migrateSiteActorToCrawler(row: SiteActorRow): CrawlerInsertRow {
  const site: SiteConfig = parseSiteConfig(safeParse(row.httpTemplate));
  const def = createDefaultSiteConfig();

  return {
    id: row.id,
    name: row.name || '整站采集',
    description: row.description || '',
    startUrls: json(site.startUrls.length ? site.startUrls : def.startUrls),
    allowedDomains: json(site.allowedDomains),
    sitemapUrl: site.sitemapUrl || '',
    respectRobots: site.respectRobots ? 1 : 0,
    perHostDelayMs: site.perHostDelayMs,
    maxConcurrency: site.maxConcurrency,
    maxPagesPerRun: site.maxPagesPerRun,
    refreshIntervalDays: site.refreshIntervalDays,
    timeoutSec: site.timeoutSec,
    retryConfig: json(site.retry),
    snapshotPolicy: json(site.snapshot),
    parseRules: json(extractParseRules(row.httpTemplate)),
    proxyUrls: json(site.proxyUrls),
    browserConfig: site.browser ? json(site.browser) : 'null',
    status: row.status === 'active' ? 'active' : 'active',
    createdBy: row.createdBy || 'system',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

/** 旧单组 parseRules → 默认解析任务（'default' 保留固定 dataset 名 results-<crawlerId>） */
export function buildDefaultParseTask(parseRules: unknown[]): unknown {
  return { id: 'default', name: '默认解析', rules: Array.isArray(parseRules) ? parseRules : [] };
}

/** Crawler 结果 → site 模式 httpTemplate（run.service 执行编排消费，兼容 parseSiteConfig） */
export function crawlerToSiteHttpTemplate(c: {
  startUrls: string[]; allowedDomains: string[]; sitemapUrl: string;
  respectRobots: boolean; perHostDelayMs: number; maxConcurrency: number;
  maxPagesPerRun: number; refreshIntervalDays: number; timeoutSec: number;
  retry: { maxRetries: number; statusCodes: number[] };
  snapshot: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
  parseRules: unknown[]; proxyUrls: string[]; browserConfig: unknown;
  categoryRules?: unknown[];
  parseTasks?: unknown[];
  attachmentRules?: unknown[];
  templateId?: string;
  region?: string;
}): Record<string, unknown> {
  return {
    mode: 'site',
    site: {
      startUrls: c.startUrls,
      allowedDomains: c.allowedDomains,
      sitemapUrl: c.sitemapUrl || null,
      respectRobots: c.respectRobots,
      perHostDelayMs: c.perHostDelayMs,
      maxConcurrency: c.maxConcurrency,
      maxPagesPerRun: c.maxPagesPerRun,
      refreshIntervalDays: c.refreshIntervalDays,
      timeoutSec: c.timeoutSec,
      retry: c.retry,
      snapshot: c.snapshot,
      browser: c.browserConfig ?? null,
      proxyUrls: c.proxyUrls,
    },
    parseRules: c.parseRules,
    parseTasks: Array.isArray(c.parseTasks) ? c.parseTasks : [],
    categoryRules: c.categoryRules ?? [],
    attachmentRules: Array.isArray(c.attachmentRules) ? c.attachmentRules : [],
    templateId: c.templateId ?? '',
    region: c.region ?? '',
    // runActorProcess 的代理注入读取这两个字段（crawlee ProxyConfiguration）
    proxyList: c.proxyUrls,
    proxyUrl: '',
  };
}
