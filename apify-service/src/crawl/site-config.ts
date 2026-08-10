/**
 * 整站采集（mode: site）配置定义
 *
 * 存于 apify_actor.http_template：{ mode: 'site', site: { ... } }
 * 独立于 scraper.service 的 ScraperConfig（不动原有四模式），仅 crawl 模块消费。
 */

/** 重试策略 */
export interface SiteRetryConfig {
  /** 重试次数（含首次外的重试） */
  maxRetries: number;
  /** 触发重试的状态码 */
  statusCodes: number[];
}

/** 快照保留策略（P2 实现清理任务，此处仅配置承载） */
export interface SiteSnapshotPolicy {
  /** 每 URL 保留最近 N 版 */
  keepVersionsPerUrl: number;
  /** 超过 N 天的快照清理 */
  maxAgeDays: number;
  /** 是否保存响应头 */
  storeHeaders: boolean;
}

/** 浏览器渲染规则（SPA，P2 启用，P0 预留） */
export interface SiteBrowserConfig {
  /** 命中正则的 URL 走 Playwright 渲染快照 */
  urlPatterns: string[];
}

/** 整站采集完整配置 */
export interface SiteConfig {
  /** 起始 URL 列表 */
  startUrls: string[];
  /** 域名白名单（空 → 继承起始 URL 域名） */
  allowedDomains: string[];
  /** 是否遵守 robots.txt（P2 实现） */
  respectRobots: boolean;
  /** sitemap 种子 URL（P2 实现） */
  sitemapUrl: string | null;
  /** 每 host 请求间隔（毫秒） */
  perHostDelayMs: number;
  /** 全局并发数 */
  maxConcurrency: number;
  /** 单次 run 抓取页面上限 */
  maxPagesPerRun: number;
  /** 链接发现最大深度（0 = 仅起始页；留空/0 表示不限制） */
  maxDepth: number;
  /** 单响应体大小上限（字节，超限跳过快照，防 OOM） */
  maxBodyBytes: number;
  /** 是否允许抓取私网/内网地址（安全默认 false，SSRF 防护） */
  allowPrivateIp: boolean;
  /** 增量重抓周期（天） */
  refreshIntervalDays: number;
  /** run 超时（秒） */
  timeoutSec: number;
  retry: SiteRetryConfig;
  snapshot: SiteSnapshotPolicy;
  /** SPA 渲染规则（预留） */
  browser: SiteBrowserConfig | null;
  /** 代理 URL 列表 */
  proxyUrls: string[];
}

/** 创建默认整站采集配置 */
export function createDefaultSiteConfig(): SiteConfig {
  return {
    startUrls: [],
    allowedDomains: [],
    respectRobots: true,
    sitemapUrl: null,
    perHostDelayMs: 800,
    maxConcurrency: 5,
    maxPagesPerRun: 20000,
    maxDepth: 0,
    maxBodyBytes: 20 * 1024 * 1024,
    allowPrivateIp: false,
    refreshIntervalDays: 7,
    timeoutSec: 3600,
    retry: { maxRetries: 3, statusCodes: [429, 500, 502, 503] },
    snapshot: { keepVersionsPerUrl: 3, maxAgeDays: 180, storeHeaders: true },
    browser: null,
    proxyUrls: [],
  };
}

/** 从 http_template JSON 解析 SiteConfig（缺省合并默认值，容错） */
export function parseSiteConfig(raw: unknown): SiteConfig {
  const def = createDefaultSiteConfig();
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const site = (src.site && typeof src.site === 'object' ? src.site : {}) as Record<string, any>;

  const toStrArray = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

  return {
    startUrls: toStrArray(site.startUrls).length ? toStrArray(site.startUrls) : def.startUrls,
    allowedDomains: toStrArray(site.allowedDomains),
    respectRobots: typeof site.respectRobots === 'boolean' ? site.respectRobots : def.respectRobots,
    sitemapUrl: typeof site.sitemapUrl === 'string' && site.sitemapUrl ? site.sitemapUrl : null,
    perHostDelayMs: typeof site.perHostDelayMs === 'number' ? site.perHostDelayMs : def.perHostDelayMs,
    maxConcurrency: typeof site.maxConcurrency === 'number' ? site.maxConcurrency : def.maxConcurrency,
    maxPagesPerRun: typeof site.maxPagesPerRun === 'number' ? site.maxPagesPerRun : def.maxPagesPerRun,
    maxDepth: typeof site.maxDepth === 'number' ? site.maxDepth : def.maxDepth,
    maxBodyBytes: typeof site.maxBodyBytes === 'number' ? site.maxBodyBytes : def.maxBodyBytes,
    allowPrivateIp: typeof site.allowPrivateIp === 'boolean' ? site.allowPrivateIp : def.allowPrivateIp,
    refreshIntervalDays: typeof site.refreshIntervalDays === 'number' ? site.refreshIntervalDays : def.refreshIntervalDays,
    timeoutSec: typeof site.timeoutSec === 'number' ? site.timeoutSec : def.timeoutSec,
    retry: {
      maxRetries: typeof site.retry?.maxRetries === 'number' ? site.retry.maxRetries : def.retry.maxRetries,
      // statusCodes 为数字数组（[429,500,...]），toStrArray 会误滤，单独解析
      statusCodes: Array.isArray(site.retry?.statusCodes)
        ? site.retry.statusCodes.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
        : def.retry.statusCodes,
    },
    snapshot: {
      keepVersionsPerUrl: typeof site.snapshot?.keepVersionsPerUrl === 'number' ? site.snapshot.keepVersionsPerUrl : def.snapshot.keepVersionsPerUrl,
      maxAgeDays: typeof site.snapshot?.maxAgeDays === 'number' ? site.snapshot.maxAgeDays : def.snapshot.maxAgeDays,
      storeHeaders: typeof site.snapshot?.storeHeaders === 'boolean' ? site.snapshot.storeHeaders : def.snapshot.storeHeaders,
    },
    browser:
      site.browser && Array.isArray(site.browser.urlPatterns) && site.browser.urlPatterns.length
        ? { urlPatterns: toStrArray(site.browser.urlPatterns) }
        : null,
    proxyUrls: toStrArray(site.proxyUrls),
  };
}

/** 校验 SiteConfig，返回错误信息列表（空数组 = 通过） */
export function validateSiteConfig(config: SiteConfig): string[] {
  const errors: string[] = [];
  if (!config.startUrls.length) {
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
  // 域名白名单非必填：调用方会在校验前从 startUrls 继承（inferAllowedDomains）
  if (config.perHostDelayMs < 0) errors.push('每 host 请求间隔不能为负数');
  if (config.maxConcurrency < 1 || config.maxConcurrency > 50)
    errors.push('并发数需在 1-50 之间');
  if (config.maxPagesPerRun < 1) errors.push('单次 run 页面上限需 ≥ 1');
  if (config.refreshIntervalDays < 1) errors.push('增量重抓周期需 ≥ 1 天');
  // 浏览器渲染正则校验（非法正则不落库，前端/API 双保险）
  for (const p of config.browser?.urlPatterns ?? []) {
    try {
      new RegExp(p);
    } catch {
      errors.push(`浏览器渲染正则非法: ${p}`);
    }
  }
  return errors;
}

/** 由 startUrls 推导默认域名白名单 */
export function inferAllowedDomains(startUrls: string[]): string[] {
  const domains: string[] = [];
  for (const u of startUrls) {
    try {
      domains.push(new URL(u).hostname);
    } catch {
      // 忽略非法 URL
    }
  }
  return domains;
}
