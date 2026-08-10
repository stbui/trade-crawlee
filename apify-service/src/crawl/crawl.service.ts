/**
 * 整站采集服务（模块 A 爬虫）
 *
 * 职责：
 * - executeSiteCrawl：准备采集批次（frontier 取号 / batch 文件 / 子进程脚本），
 *   子进程由 run.service 负责 spawn（复用日志/超时/中止机制）
 * - importManifest：子进程退出后导入快照索引 + 回写 frontier + 新链接入队
 *
 * 子进程数据契约（纯文件协议，不依赖宿主 API）：
 * - 入：ACTOR_SITE_BATCH（batch JSON 文件，URL 列表）
 * - 出：ACTOR_SNAPSHOT_DIR/manifest-<runId>.jsonl（每行一条抓取结果）
 *   成功行: { url, finalUrl, statusCode, mimeType, charset, sha256, size, gzSize,
 *            storedPath, headers, links, failed: false }
 *   失败行: { url, failed: true, error }
 */
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, count, sql, inArray } from 'drizzle-orm';
import { mkdir, writeFile, readFile, unlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import {
  apifyRequestQueueTable,
  apifySnapshotTable,
  apifySiteUrlTable,
  apifyParseStateTable,
  apifyCrawlerTable,
} from '../database/schema';
import { now, uid, safeJson } from '../common/utils';
import { safeFetch } from '../common/safe-fetch';
import { WorkspaceService } from '../workspace/workspace.service';
import { SnapshotService } from '../snapshot/snapshot.service';
import { WebhookService } from '../webhook/webhook.service';
import { FrontierService } from './frontier.service';
import { detectBrowserExecutable } from './browser-executable';
import {
  SiteConfig,
  parseSiteConfig,
  validateSiteConfig,
  inferAllowedDomains,
} from './site-config';
import { CategoryRule, categorizeUrl, parseCategoryRules } from './category';
import { pickStableUA } from './ua-pool';
import {
  parseRobotsTxt,
  isAllowedByRobots,
  robotsUrlFor,
} from './robots';

/** 整站采集准备结果（交给 run.service 执行子进程） */
export interface SiteCrawlPrepared {
  /** 是否无到期 URL（run 秒结束） */
  skipped: boolean;
  /** 子进程入口文件（相对 workspace） */
  mainFile?: string;
  /** 批次 URL 数 */
  batchCount?: number;
  /** 注入子进程环境变量（batch/manifest/快照目录） */
  env?: Record<string, string>;
  /** 子进程退出回调（导入 manifest，无论成败） */
  onBeforeFinish?: (runId: string, status: string, error?: string) => Promise<void>;
}

interface ManifestEntry {
  url?: string;
  finalUrl?: string;
  statusCode?: number;
  mimeType?: string;
  charset?: string;
  sha256?: string;
  size?: number;
  gzSize?: number;
  storedPath?: string;
  headers?: Record<string, string>;
  links?: string[];
  version?: number;
  failed?: boolean;
  error?: string;
}

@Injectable()
export class CrawlService implements OnModuleInit {
  private readonly logger = new Logger(CrawlService.name);

  /** 每日低峰自动清理标记（防同日重复执行） */
  private dailyCleanupRan = false;

  async onModuleInit(): Promise<void> {
    // 每日低峰（03:30 后首次整点检查）自动执行快照保留策略清理
    const timer = setInterval(() => {
      void this.maybeRunDailyCleanup();
    }, 3600_000);
    timer.unref();
    void this.maybeRunDailyCleanup();
  }

  /** 每日低峰自动清理：遍历全部爬虫按保留策略清理冗余快照（幂等，同日只跑一次） */
  private async maybeRunDailyCleanup(): Promise<void> {
    const nowH = new Date().getHours();
    if (this.dailyCleanupRan || (nowH !== 3 && nowH !== 4)) return;
    this.dailyCleanupRan = true;
    try {
      const drizzle = await this.db.getDb();
      const crawlers = await drizzle.select({ id: apifyCrawlerTable.id }).from(apifyCrawlerTable).execute();
      let deletedRows = 0;
      let deletedFiles = 0;
      for (const c of crawlers) {
        try {
          const [row] = await drizzle
            .select({ snapshot_policy: apifyCrawlerTable.snapshot_policy })
            .from(apifyCrawlerTable)
            .where(eq(apifyCrawlerTable.id, c.id))
            .limit(1)
            .execute();
          if (!row) continue;
          const snapshot = safeJson(row.snapshot_policy, { keepVersionsPerUrl: 3, maxAgeDays: 90, storeHeaders: true });
          const r = await this.snapshotService.cleanupByPolicy(c.id, snapshot);
          deletedRows += r.deletedRows;
          deletedFiles += r.deletedFiles;
        } catch { /* 单站清理失败不影响其他 */ }
      }
      if (deletedRows > 0) {
        this.logger.log(`每日低峰自动清理完成: 删除快照 ${deletedRows} 条（${deletedFiles} 文件）`);
      }
    } catch (err: unknown) {
      this.logger.warn(`每日低峰自动清理失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** robots.txt 内存缓存：domain → { rule, fetchedAt }（TTL 1 小时） */
  private readonly robotsCache = new Map<string, { rule: ReturnType<typeof parseRobotsTxt> | null; fetchedAt: number }>();
  /** sitemap 解析缓存：sitemapUrl → { urls, fetchedAt }（TTL 24 小时） */
  private readonly sitemapCache = new Map<string, { urls: string[]; fetchedAt: number }>();

  constructor(
    private readonly db: DatabaseService,
    private readonly workspaceService: WorkspaceService,
    private readonly snapshotService: SnapshotService,
    private readonly webhookService: WebhookService,
    private readonly frontierService: FrontierService,
  ) {}

  // ==================== robots.txt 尊重 ====================

  /** 获取域名 robots 规则（缓存 + TTL；获取失败视为允许） */
  private async getRobotsRule(url: string): Promise<ReturnType<typeof parseRobotsTxt> | null> {
    let domain: string;
    try {
      domain = new URL(url).hostname;
    } catch {
      return null;
    }
    const cached = this.robotsCache.get(domain);
    if (cached && Date.now() - cached.fetchedAt < 3600_000) return cached.rule;

    let rule: ReturnType<typeof parseRobotsTxt> | null = null;
    const robotsUrl = robotsUrlFor(url);
    if (robotsUrl) {
      try {
        const res = await safeFetch(robotsUrl, {
          headers: { 'user-agent': 'trade-crawlee/1.0' },
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) rule = parseRobotsTxt(await res.text());
        // 404 等失败 → 视为无限制（标准行为）
      } catch {
        // 网络错误 → 视为无限制
      }
    }
    this.robotsCache.set(domain, { rule, fetchedAt: Date.now() });
    // 缓存上限（100 域名），防长期运行内存无限增长
    if (this.robotsCache.size > 100) {
      const oldest = this.robotsCache.keys().next().value;
      if (oldest) this.robotsCache.delete(oldest);
    }
    return rule;
  }

  /** 按 robots 规则过滤 URL 列表（respectRobots=false 时直接放行） */
  async filterByRobots(urls: string[], opts?: { respectRobots?: boolean }): Promise<string[]> {
    const respectRobots = opts?.respectRobots ?? true;
    if (!respectRobots || !urls.length) return urls;
    // 按域名分组取规则，避免重复 fetch
    const rules = new Map<string, ReturnType<typeof parseRobotsTxt> | null>();
    const result: string[] = [];
    for (const url of urls) {
      let domain = '';
      try {
        domain = new URL(url).hostname;
      } catch {
        continue;
      }
      if (!rules.has(domain)) rules.set(domain, await this.getRobotsRule(url));
      const rule = rules.get(domain) ?? null;
      if (isAllowedByRobots(url, rule)) result.push(url);
    }
    return result;
  }

  // ==================== sitemap 种子 ====================

  /** 解析 sitemap（支持嵌套 index，限深度 2，顶层 24h 缓存），返回 URL 列表 */
  private async parseSitemap(sitemapUrl: string, depth = 0): Promise<string[]> {
    if (depth > 2) return [];
    // 顶层 sitemap 走缓存；嵌套 index 子 sitemap 不缓存（当日为准）
    if (depth === 0) {
      const cached = this.sitemapCache.get(sitemapUrl);
      if (cached && Date.now() - cached.fetchedAt < 86_400_000) return cached.urls;
    }
    try {
      const res = await safeFetch(sitemapUrl, {
        headers: { 'user-agent': 'trade-crawlee/1.0' },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) return [];
      const text = await res.text();
      const urls: string[] = [];

      // <loc> 提取（sitemap 与 sitemap index 通用；index 递归展开）
      const locRegex = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
      let m: RegExpExecArray | null;
      while ((m = locRegex.exec(text)) !== null) {
        const loc = m[1].trim();
        if (!loc) continue;
        if (/<sitemapindex/i.test(text)) {
          urls.push(...(await this.parseSitemap(loc, depth + 1)));
        } else {
          urls.push(loc);
        }
      }
      if (depth === 0) {
        this.sitemapCache.set(sitemapUrl, { urls, fetchedAt: Date.now() });
        // 防止内存无限增长：超过 100 条清理最旧
        if (this.sitemapCache.size > 100) {
          const oldest = this.sitemapCache.keys().next().value;
          if (oldest) this.sitemapCache.delete(oldest);
        }
      }
      return urls;
    } catch {
      return [];
    }
  }

  // ==================== 采集准备 ====================

  /**
   * 整站采集准备：配置解析 → frontier 初始化 → 取号 → batch 文件 → 子进程脚本。
   * 无到期 URL 时返回 skipped（run 直接成功结束）。
   */
  async executeSiteCrawl(
    actor: any,
    runId: string,
    input: any,
  ): Promise<SiteCrawlPrepared> {
    const config = parseSiteConfig(actor.httpTemplate || {});
    const categoryRules = parseCategoryRules((actor.httpTemplate || {}).categoryRules);
    const safeInput = input || {};

    // input 覆盖（mode: full / incremental；单次页数上限）
    const mode: 'full' | 'incremental' =
      safeInput.mode === 'full' ? 'full' : 'incremental';
    if (typeof safeInput.maxPagesPerRun === 'number') {
      config.maxPagesPerRun = safeInput.maxPagesPerRun;
    }

    // 域名白名单为空 → 先继承起始 URL 域名，再校验（白名单非必填，继承后必然非空）
    if (!config.allowedDomains.length) {
      config.allowedDomains = inferAllowedDomains(config.startUrls);
    }

    const errors = validateSiteConfig(config);
    if (errors.length) {
      throw new Error(`站点配置校验失败: ${errors.join('; ')}`);
    }

    const siteId = actor.id;
    const snapshotRoot = await this.snapshotService.getSiteRoot(siteId);
    await mkdir(snapshotRoot, { recursive: true });

    // 初始化 frontier：站点首次采集（无任何 URL 行）→ 起始 URL 入队
    // 每次 run 都入队 startUrls（enqueueUrls 按 (site_id, url_normalized) 去重，
    // 已存在的自然跳过）——配置新增的起始 URL 立即生效（M9）
    if (config.startUrls.length > 0) {
      const added = await this.frontierService.enqueueUrls(
        siteId,
        config.startUrls.map((url) => ({
          url,
          depth: 0,
          category: categorizeUrl(url, categoryRules)?.category ?? '',
        })),
      );
      if (added > 0) {
        this.logger.log(`起始 URL 补入队: site=${siteId}, added=${added}`);
      }
    }

    // 全量模式：重置全部非 fetched 行 + sitemap 种子入队
    if (mode === 'full') {
      const reset = await this.frontierService.resetForFullCrawl(siteId);
      this.logger.log(`全量模式重置: site=${siteId}, rows=${reset}`);
    }

    // sitemap 种子：每次 run 补入队（有 24h 缓存 + enqueueUrls 去重兜底），
    // 配置新增的 sitemapUrl 立即生效（M9）
    if (config.sitemapUrl) {
      try {
        const sitemapUrls = await this.parseSitemap(config.sitemapUrl);
        // 先域名白名单过滤（避免为无关域名发 robots 请求），再 robots 过滤
        const domainFiltered = sitemapUrls
          .filter((u) => this.frontierService.isAllowed(u, config.allowedDomains));
        const finalUrls = await this.filterByRobots(domainFiltered, config);
        if (finalUrls.length) {
          const added = await this.frontierService.enqueueUrls(
            siteId,
            finalUrls.map((u) => ({
              url: u,
              depth: 0,
              referrer: config.sitemapUrl!,
              category: categorizeUrl(u, categoryRules)?.category ?? '',
            })),
          );
          if (added > 0) {
            this.logger.log(`sitemap 种子补入队: site=${siteId}, parsed=${sitemapUrls.length}, allowed=${domainFiltered.length}, added=${added}`);
          }
        }
      } catch (err) {
        this.logger.warn(`sitemap 解析失败: ${(err as Error).message}`);
      }
    }

    // 先回收上次崩溃遗留的 processing 死行，再取到期 URL 批次
    await this.frontierService.reclaimStaleProcessing(siteId).catch((err) => {
      this.logger.warn(`processing 死行回收失败: ${(err as Error).message}`);
    });
    const batch = await this.frontierService.getDueUrls(
      siteId,
      config.maxPagesPerRun,
    );
    if (!batch.length) {
      return { skipped: true };
    }

    // batch 文件（子进程初始队列）
    const batchPath = join(snapshotRoot, `batch-${runId}.json`);
    await writeFile(
      batchPath,
      JSON.stringify(batch.map((u) => ({ url: u.url }))),
      'utf-8',
    );

    // 生成子进程脚本（不动用户源码）
    const mainJs = this.buildSiteCrawlerMainJs(config, siteId);
    await this.workspaceService.ensureWorkspace(siteId);
    await writeFile(
      join((await this.workspaceService.getWorkspacePath(siteId)), 'src', 'site-crawlee-main.js'),
      mainJs,
      'utf-8',
    );

    // 回写处理中状态已由 getDueUrls 完成（processing）

    return {
      skipped: false,
      mainFile: 'src/site-crawlee-main.js',
      batchCount: batch.length,
      env: {
        ACTOR_SITE_BATCH: batchPath,
        ACTOR_SNAPSHOT_DIR: snapshotRoot,
        ACTOR_MANIFEST: join(snapshotRoot, `manifest-${runId}.jsonl`),
        // 浏览器渲染模式：探测宿主 chromium 路径注入子进程（空串 = 子进程走 playwright 默认，
        // 探测不到时渲染 URL 降级静态快照，不中断 run）
        ACTOR_BROWSER_EXECUTABLE: config.browser ? detectBrowserExecutable() || '' : '',
      },
      onBeforeFinish: async (rId, status, error) => {
        await this.importManifest(siteId, config, rId, status, error, categoryRules);
      },
    };
  }

  // ==================== Manifest 导入 ====================

  /**
   * 导入子进程 manifest（无论 run 成败均执行，断点续采基础）：
   * - 成功行：快照索引导入（sha256 去重）+ frontier 回写 fetched + 新链接入队
   * - 失败行：frontier 回写 failed（指数退避，跨 run 重试）
   * - 校准 requests_count：queue_run_<runId>.handled_request_count = 本批成功页数
   */
  private async importManifest(
    siteId: string,
    config: SiteConfig,
    runId: string,
    _status: string,
    _error?: string,
    categoryRules?: CategoryRule[] | null,
  ): Promise<void> {
    const snapshotRoot = await this.snapshotService.getSiteRoot(siteId);
    const manifestPath = join(snapshotRoot, `manifest-${runId}.jsonl`);
    const batchPath = join(snapshotRoot, `batch-${runId}.json`);

    let lines: string[] = [];
    try {
      const content = await readFile(manifestPath, 'utf-8');
      lines = content.split('\n').filter(Boolean);
    } catch {
      // manifest 不存在：子进程可能根本没启动/没产出，直接清理
    }

    let imported = 0;
    let newSnapshots = 0;
    let failedCount = 0;
    let newUrls = 0;

    // 整批导入用 BEGIN IMMEDIATE 事务包裹：N 条 manifest = 4N 次 DB 往返
    // 合并为单事务提交（WAL 下大幅减少 fsync），失败整体回滚、逐行错误仍隔离
    const client = await this.db.getRawClient();
    await client.execute('BEGIN IMMEDIATE');
    try {

    for (const line of lines) {
      let entry: ManifestEntry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }

      try {
        if (entry.failed) {
          const url = entry.url || '';
          if (url) {
            const norm = this.frontierService.normalizeUrl(url);
            if (norm) {
              await this.frontierService.markFailed(siteId, norm.urlNormalized, entry.error || '抓取失败', {
                maxRetries: config.retry.maxRetries,
              });
              failedCount++;
            }
          }
          continue;
        }

        const url = entry.url || '';
        const sha256 = entry.sha256 || '';
        if (!url || !sha256) continue;
        const norm = this.frontierService.normalizeUrl(url);
        if (!norm) continue;
        const row = await this.frontierService.findByNormalized(
          siteId,
          norm.urlNormalized,
        );

        // 1. 快照索引（内容去重：已存在则不重复建索引）
        // 分类由 URL 直接推导（确定性），快照行自包含，与入队时机无关
        const result = await this.snapshotService.insertIndexOnly({
          siteId,
          urlId: row?.id ?? '',
          url,
          category: categorizeUrl(url, categoryRules)?.category ?? '',
          finalUrl: entry.finalUrl || url,
          statusCode: entry.statusCode ?? 0,
          mimeType: entry.mimeType || '',
          charset: entry.charset || '',
          sha256,
          size: entry.size ?? 0,
          gzSize: entry.gzSize ?? 0,
          storedPath: entry.storedPath || '',
          headers: entry.headers,
          fetchedAt: undefined,
        });
        if (!result.existing) {
          newSnapshots++;
          // 快照变更 Webhook（SNAPSHOT.CHANGED，fire-and-forget）
          void this.webhookService
            .deliverSnapshotChanged({
              actorId: siteId,
              crawlerId: siteId,
              snapshotId: result.snapshotId,
              url,
              sha256,
              version: entry.version ?? 1,
              statusCode: entry.statusCode ?? 0,
              fetchedAt: new Date().toISOString(),
            })
            .catch(() => {});
        }

        // 2. frontier 回写（未找到对应行也尝试用规范化 URL 匹配）
        const fetchedAt = new Date().toISOString();
        await this.frontierService.markFetched(siteId, norm.urlNormalized, {
          sha256,
          redirectTo: entry.finalUrl && entry.finalUrl !== url ? entry.finalUrl : '',
          fetchedAt,
          refreshIntervalDays: config.refreshIntervalDays,
        });

        // 3. 新链接入队（白名单过滤 + robots 尊重 + 规范化 + 深度上限）
        const nextDepth = (row?.depth ?? 0) + 1;
        const depthLimited = config.maxDepth > 0 && nextDepth > config.maxDepth;
        if (!depthLimited) {
          const domainFiltered = (entry.links || [])
            .filter((l) => this.frontierService.isAllowed(l, config.allowedDomains));
          const robotsFiltered = await this.filterByRobots(domainFiltered, config);
          const links = robotsFiltered
            .map((l) => this.frontierService.normalizeUrl(l))
            .filter((n): n is NonNullable<typeof n> => !!n)
            .map((n) => n.urlNormalized);
          if (links.length) {
            newUrls += await this.frontierService.enqueueUrls(
              siteId,
              [...new Set(links)].map((l) => ({
                url: l,
                depth: nextDepth,
                referrer: url,
                category: categorizeUrl(l, categoryRules)?.category ?? '',
              })),
            );
          }
        }
        imported++;
      } catch (err: any) {
        // 单行错误隔离：跳过该 URL（下次 run 会通过 requeue 回退重试），不中断整批导入
        this.logger.warn(
          `manifest 行处理失败，跳过: url=${entry?.url || '?'} — ${err?.message ?? err}`,
        );
        const badUrl = entry?.url || '';
        if (badUrl) {
          const norm = this.frontierService.normalizeUrl(badUrl);
          if (norm) {
            // 5 分钟退避，避免失败 URL 无限热循环重试
            await this.frontierService.requeue(siteId, norm.urlNormalized, 5 * 60_000).catch(() => {});
          }
        }
      }
    }

    // 本批未处理 URL（reclaim 跳过/子进程异常未写 manifest）→ 回退 queued，下次 run 重试
    try {
      const batchContent = await readFile(batchPath, 'utf-8').catch(() => '');
      const batchUrls: string[] = JSON.parse(batchContent || '[]').map((u: any) => u?.url || '');
      const handledUrls = new Set(
        lines
          .map((l) => {
            try {
              return JSON.parse(l).url as string;
            } catch {
              return '';
            }
          })
          .filter(Boolean),
      );
      for (const url of batchUrls) {
        if (!url || handledUrls.has(url)) continue;
        const norm = this.frontierService.normalizeUrl(url);
        if (norm) await this.frontierService.requeue(siteId, norm.urlNormalized);
      }
    } catch {
      /* 回退失败不影响主流程 */
    }

    // 校准 requests_count：finishRun 以 request_queue.handled 为准，这里按成功页数回填
    if (imported > 0) {
      try {
        await this.db
          .getDb()
          .then((drizzle) =>
            drizzle
              .update(apifyRequestQueueTable)
              .set({ handled_request_count: imported, updated_at: now() })
              .where(eq(apifyRequestQueueTable.run_id, runId))
              .execute(),
          );
      } catch {
        /* 队列行不存在时忽略（不影响主流程） */
      }
    }

    // 事务提交 / 回滚
    await client.execute('COMMIT');
    } catch (txErr: any) {
      // 整批失败：回滚（逐行错误已在循环内隔离，此处仅兜底）
      await client.execute('ROLLBACK').catch(() => {});
      this.logger.error(`Manifest 批量导入事务回滚: ${txErr?.message ?? txErr}`);
    }

    // 清理临时文件（事务外）
    for (const p of [manifestPath, batchPath]) {
      await unlink(p).catch(() => {});
    }

    this.logger.log(
      `Manifest 导入完成: site=${siteId}, run=${runId}, imported=${imported}, ` +
        `newSnapshots=${newSnapshots}, failed=${failedCount}, newUrls=${newUrls}`,
    );
  }

  // ==================== 子进程脚本生成 ====================

  /** 生成整站采集子进程脚本（CheerioCrawler，只拉取存快照，不提取数据） */
  private buildSiteCrawlerMainJs(config: SiteConfig, siteId?: string): string {
    const scriptConfig = {
      maxConcurrency: config.maxConcurrency,
      perHostDelayMs: config.perHostDelayMs,
      maxPagesPerRun: config.maxPagesPerRun,
      maxRetries: config.retry.maxRetries,
      proxyUrls: config.proxyUrls,
      allowPrivateIp: config.allowPrivateIp,
      maxBodyBytes: config.maxBodyBytes,
      browser: config.browser,
      // 站点稳定 UA（同站固定，跨站分散；爬虫子进程统一消费 CONFIG.userAgent）
      userAgent: siteId ? pickStableUA(siteId) : 'trade-crawlee/1.0',
    };
    return `/**
 * 由系统生成的整站采集脚本（mode: site）— 模块 A 爬虫
 * 只负责：抓取 → 完整 HTML 快照落盘 → 链接发现（不提取任何业务数据）
 * 用 HttpCrawler 拿原始响应字节（CheerioCrawler 的 body 是 utf-8 解码文本，
 * GBK/GB2312 站点会乱码，且拿不到原始字节），链接提取用 cheerio 独立解析。
 * 修改请在 Actor 配置中操作
 */
import { Actor, log } from 'apify';
import { HttpCrawler, ProxyConfiguration } from 'crawlee';
import * as cheerio from 'cheerio';
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** 按 charset 解码 Buffer；非 UTF-8（GBK/GB2312/Big5 等）用 iconv-lite，失败回退 utf-8 */
let iconv = null;
async function decodeBody(buf, charset) {
  const enc = (charset || 'utf-8').toLowerCase().replace(/["']/g, '');
  if (enc === '' || enc === 'utf-8' || enc === 'utf8') return buf.toString('utf-8');
  try {
    if (!iconv) iconv = await import('iconv-lite');
    return iconv.decode(buf, enc);
  } catch {
    return buf.toString('utf-8');
  }
}

await Actor.init();

const CONFIG = ${JSON.stringify(scriptConfig, null, 2)};
const BATCH_FILE = process.env.ACTOR_SITE_BATCH || '';
const SNAPSHOT_ROOT = process.env.ACTOR_SNAPSHOT_DIR || '';
const MANIFEST_FILE = process.env.ACTOR_MANIFEST || join(SNAPSHOT_ROOT, 'manifest.jsonl');

const USER_AGENT = CONFIG.userAgent || 'trade-crawlee/1.0';

function sha256hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// ==================== 浏览器渲染分支（Playwright） ====================
// 命中 browser.urlPatterns 的 URL 走浏览器渲染：绕过 JS 挑战（412 壳）与动态加载，
// 快照存渲染后 DOM 并从中提取链接。渲染失败降级静态管线，不中断 run。

const RENDER_TIMEOUT_MS = 30000;
const RENDER_CONCURRENCY = Math.min(CONFIG.maxConcurrency, 2);
const BROWSER_EXECUTABLE = process.env.ACTOR_BROWSER_EXECUTABLE || '';
const RENDER_PATTERNS = (CONFIG.browser && Array.isArray(CONFIG.browser.urlPatterns) ? CONFIG.browser.urlPatterns : [])
  .map(function (p) { try { return new RegExp(p); } catch (e) { return null; } })
  .filter(Boolean);
function shouldRender(url) { return RENDER_PATTERNS.some(function (re) { return re.test(url); }); }

// 浏览器单例（惰性 launch，失败可重试）
let browserPromise = null;
async function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium
      .launch({
        headless: true,
        executablePath: BROWSER_EXECUTABLE || undefined,
        args: process.platform === 'linux' ? ['--disable-dev-shm-usage', '--no-sandbox'] : [],
      })
      .catch(function (err) { browserPromise = null; throw err; });
  }
  return browserPromise;
}

// 渲染并发信号量（每页 ~100-150MB，默认最多 2 页并发）
const renderSlots = [];
async function acquireRenderSlot() {
  while (renderSlots.length >= RENDER_CONCURRENCY) await new Promise((r) => setTimeout(r, 200));
  renderSlots.push(1);
}
function releaseRenderSlot() { renderSlots.pop(); }

/**
 * Playwright 渲染页面。
 * 坑：domcontentloaded 会被 412 挑战 JS 阻塞 30s 超时 → waitUntil:'commit' 立即返回，
 * 再用 waitForFunction 轮询等待真实内容出现（标题非空 + a[href] >= 10）。
 */
async function renderPage(url) {
  const browser = await getBrowser();
  const page = await browser.newPage({ userAgent: USER_AGENT });
  try {
    const resp = await page.goto(url, { waitUntil: 'commit', timeout: RENDER_TIMEOUT_MS });
    const statusCode = resp ? resp.status() : 0;
    await page.waitForFunction(
      function () {
        return document.title.trim().length > 0 && document.querySelectorAll('a[href]').length >= 10;
      },
      { timeout: RENDER_TIMEOUT_MS, polling: 500 },
    );
    const html = await page.content();
    return { html: html, finalUrl: page.url(), statusCode: statusCode };
  } finally {
    await page.close().catch(function () {});
  }
}

/** 链接提取（静态/渲染两分支共享；baseUrl 用重定向后的最终 URL） */
function extractLinks(html, baseUrl) {
  const links = [];
  try {
    const $ = cheerio.load(html);
    $('a[href]').each(function (_i, el) {
      const href = $(el).attr('href');
      if (!href) return;
      try {
        const u = new URL(href, baseUrl);
        if (['http:', 'https:'].includes(u.protocol)) links.push(u.href);
      } catch (e) { /* 忽略非法链接 */ }
    });
  } catch (e) { /* HTML 解析失败不影响快照落盘 */ }
  return links;
}

/** 渲染快照落盘 + manifest（渲染后 DOM 一律 utf-8） */
function storeRenderedSnapshot(request, rendered) {
  const body = Buffer.from(rendered.html, 'utf-8');
  const links = extractLinks(rendered.html, rendered.finalUrl || request.url);
  const sha = sha256hex(body);
  const gz = gzipSync(body, { level: 6 });
  const ts = new Date().toISOString();
  const rel = ts.slice(0, 4) + '/' + ts.slice(5, 7) + '/' + sha.slice(0, 2) + '/' + sha + '.html.gz';
  const abs = join(SNAPSHOT_ROOT, rel);
  fs.mkdirSync(join(SNAPSHOT_ROOT, ts.slice(0, 4), ts.slice(5, 7), sha.slice(0, 2)), { recursive: true });
  const tmp = abs + '.tmp';
  fs.writeFileSync(tmp, gz);
  fs.renameSync(tmp, abs);
  writeManifest({
    url: request.url,
    finalUrl: rendered.finalUrl || request.url,
    statusCode: rendered.statusCode || 0,
    mimeType: 'text/html',
    charset: 'utf-8',
    sha256: sha,
    size: body.length,
    gzSize: gz.length,
    storedPath: rel,
    headers: {},
    links: links,
    rendered: true,
    failed: false,
  });
}

/** 私网地址检测（SSRF 防护；hostname 字面判断，DNS rebinding 场景由宿主导入白名单兜底） */
function isPrivateHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
    const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      if (a === 10) return true;
      if (a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
    }
    if (host === '::1' || host === '::') return true;
  } catch { /* 非法 URL 不拦截（crawlee 会自行失败） */ }
  return false;
}

/** 响应头精简（去敏感 + 截断） */
function sanitizeHeaders(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const key = String(k).toLowerCase();
    if (['set-cookie', 'content-length', 'content-encoding'].includes(key)) continue;
    out[key] = String(v).slice(0, 500);
  }
  return out;
}

/** 追加 manifest 行（同步写，单进程内无竞态） */
function writeManifest(entry) {
  fs.appendFileSync(MANIFEST_FILE, JSON.stringify(entry) + '\\n');
}

await Actor.main(async () => {
  const batch = JSON.parse(fs.readFileSync(BATCH_FILE, 'utf-8'));
  const queue = await Actor.openRequestQueue();
  await queue.addRequests(
    batch.map((u) => ({
      url: u.url,
      uniqueKey: u.url,
      headers: { 'user-agent': USER_AGENT },
    })),
  );
  log.info(\`整站采集批次启动: \${batch.length} 条 URL\`);

  // per-host 限速：crawlee 的 sameDomainDelaySecs 在批量同域请求时会因 reclaim
  // 竞态导致队列被误判为空而提前 shutdown，这里在 handler 内自行控制（更可靠）
  const hostLastRequest = new Map();
  async function enforcePerHostDelay(url) {
    try {
      const host = new URL(url).hostname;
      const last = hostLastRequest.get(host) || 0;
      const wait = CONFIG.perHostDelayMs - (Date.now() - last);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      hostLastRequest.set(host, Date.now());
    } catch { /* 非法 URL 不延迟 */ }
  }

  const crawler = new HttpCrawler({
    requestQueue: queue,
    maxRequestsPerCrawl: CONFIG.maxPagesPerRun,
    maxConcurrency: CONFIG.maxConcurrency,
    maxRequestRetries: CONFIG.maxRetries,
    // 渲染模式页面最长 commit+轮询 30s + content() 序列化大 DOM，60s 偏紧
    requestHandlerTimeoutSecs: CONFIG.browser ? 120 : 60,
    ...(CONFIG.proxyUrls.length > 0
      ? { proxyConfiguration: new ProxyConfiguration({ proxyUrls: CONFIG.proxyUrls }) }
      : {}),
    async requestHandler({ request, response, body, contentType }) {
      await enforcePerHostDelay(request.url);
      // 私网拦截（SSRF 防护，site.allowPrivateIp=true 可关闭）
      // 同时检查原始 URL 与重定向后的最终 URL（response.url），防止 302 → 内网
      const finalUrl = response?.url || request.url;
      if (!CONFIG.allowPrivateIp && (isPrivateHost(request.url) || isPrivateHost(finalUrl))) {
        writeManifest({ url: request.url, failed: true, error: '私网地址拦截（SSRF）' });
        return;
      }

      // 浏览器渲染分支：命中 urlPatterns 的 URL 用 Playwright 渲染后取 DOM 快照
      // （绕过 JS 挑战/动态加载），失败降级静态管线（不中断、不丢数据）
      if (shouldRender(request.url)) {
        await acquireRenderSlot();
        try {
          const rendered = await renderPage(request.url);
          // 渲染后重定向也要查私网（浏览器内跳转可能绕过 SSRF）
          if (!CONFIG.allowPrivateIp && isPrivateHost(rendered.finalUrl)) {
            writeManifest({ url: request.url, failed: true, error: '渲染后重定向到私网地址（SSRF）' });
            return;
          }
          storeRenderedSnapshot(request, rendered);
          return;
        } catch (err) {
          // @apify/log 的 API 是 log.warning()（无 log.warn）
          log.warning('渲染失败,降级静态快照: ' + request.url + ' — ' + (err && err.message ? err.message : err));
        } finally {
          releaseRenderSlot();
        }
      }

      try {
        // 响应体大小上限（防 OOM/磁盘撑爆；超限跳过该页快照，记录失败）
        const maxBody = CONFIG.maxBodyBytes || 20 * 1024 * 1024;
        if (body && Buffer.isBuffer(body) && body.length > maxBody) {
          writeManifest({ url: request.url, failed: true, error: \`响应体超限: \${body.length} > \${maxBody} 字节\` });
          return;
        }
        // body 为 Buffer：crawlee 已按响应 charset 解码（GBK 等已转 utf-8），
        // contentType.encoding 即 body 的实际编码——快照元数据的 charset 以此为准，
        // 离线解析层按该编码解码，保证 GBK/GB2312 站点不乱码。
        const headers = sanitizeHeaders(response.headers || {});
        const charset = (contentType && contentType.encoding) || 'utf8';

        // 链接发现（仅遍历用途，不提取数据）— 按实际 charset 解码，避免 GBK 页乱码链接；
        // 用重定向后的最终 URL 作为相对链接解析基准（M2）
        let links = [];
        try {
          links = extractLinks(await decodeBody(body, charset), response.url || request.url);
        } catch { /* HTML 解析失败不影响快照落盘 */ }

        // 快照落盘：<yyyy>/<mm>/<sha[0:2]>/<sha>.html.gz（原子写：tmp + rename）
        const sha = sha256hex(body);
        const gz = gzipSync(body, { level: 6 });
        const ts = new Date().toISOString();
        const rel = \`\${ts.slice(0, 4)}/\${ts.slice(5, 7)}/\${sha.slice(0, 2)}/\${sha}.html.gz\`;
        const abs = join(SNAPSHOT_ROOT, rel);
        fs.mkdirSync(join(SNAPSHOT_ROOT, ts.slice(0, 4), ts.slice(5, 7), sha.slice(0, 2)), { recursive: true });
        const tmp = abs + '.tmp';
        fs.writeFileSync(tmp, gz);
        fs.renameSync(tmp, abs);

        writeManifest({
          url: request.url,
          finalUrl: response.url || request.url,
          statusCode: response.statusCode || 0,
          mimeType: String(headers['content-type'] || '').split(';')[0].trim(),
          charset,
          sha256: sha,
          size: body.length,
          gzSize: gz.length,
          storedPath: rel,
          headers,
          links,
          failed: false,
        });
      } catch (err) {
        log.error(\`快照写入失败: \${request.url} — \${err?.message || err}\`);
      }
    },
    async failedRequestHandler({ request }) {
      writeManifest({
        url: request.url,
        failed: true,
        error: (request.errorMessages || []).join('; ').slice(0, 500) || '抓取失败',
      });
    },
  });

  await crawler.run();
  log.info('整站采集批次完成');
  // 渲染模式收尾：显式关闭浏览器（子进程退出也会自然关闭，此处兜底防泄漏）
  if (browserPromise) {
    await (await browserPromise).close().catch(function () {});
  }
});
`;
  }

  // ==================== 站点统计 ====================

  /** 站点综合统计（FR-07 stats 端点） */
  async getSiteStats(siteId: string): Promise<Record<string, unknown>> {
    const [urlStats, snapshotCount, diskBytes, parseRows, categoryRows] = await Promise.all([
      this.frontierService.getStats(siteId),
      this.snapshotService.countBySite(siteId),
      this.snapshotService.diskBytesBySite(siteId),
      this.db.getDb().then((drizzle) =>
        drizzle
          .select({
            parseStatus: apifySnapshotTable.parse_status,
            c: count(),
          })
          .from(apifySnapshotTable)
          .where(eq(apifySnapshotTable.site_id, siteId))
          .groupBy(apifySnapshotTable.parse_status),
      ),
      this.db.getDb().then((drizzle) =>
        drizzle
          .select({
            category: apifySnapshotTable.category,
            c: count(),
          })
          .from(apifySnapshotTable)
          .where(eq(apifySnapshotTable.site_id, siteId))
          .groupBy(apifySnapshotTable.category),
      ),
    ]);
    const parseStatusCounts: Record<string, number> = {};
    for (const row of parseRows) {
      parseStatusCounts[row.parseStatus] = Number(row.c);
    }
    // 各解析任务状态计数：真实语义 = COALESCE(state.status, 'pending')（惰性 pending），
    // 以快照为主表 left join 任务态聚合，与快照页/解析扫描口径一致
    const drizzle = await this.db.getDb();
    const crawlerRow = await drizzle
      .select({ parseTasks: apifyCrawlerTable.parse_tasks })
      .from(apifyCrawlerTable)
      .where(eq(apifyCrawlerTable.id, siteId))
      .execute();
    let taskIds: string[] = [];
    try {
      const parsed = JSON.parse(crawlerRow[0]?.parseTasks ?? '[]');
      if (Array.isArray(parsed)) taskIds = parsed.map((t: any) => t?.id).filter(Boolean);
    } catch { /* 非法 JSON 按无任务 */ }
    // 各任务先置零（0 快照任务输出全 0），再单条 SQL 聚合——
    // 快照主表 left join 任务态（UNIQUE(snapshot_id, task_id) 保证不膨胀），GROUP BY 加 task_id 维度
    const taskStateCounts: Record<string, Record<string, number>> = {};
    for (const taskId of taskIds) {
      taskStateCounts[taskId] = { pending: 0, done: 0, failed: 0, skipped: 0 };
    }
    if (taskIds.length) {
      const effStatus = sql<string>`COALESCE(${apifyParseStateTable.status}, 'pending')`;
      const rows = await drizzle
        .select({ taskId: apifyParseStateTable.task_id, status: effStatus, c: count() })
        .from(apifySnapshotTable)
        .leftJoin(
          apifyParseStateTable,
          and(
            eq(apifyParseStateTable.snapshot_id, apifySnapshotTable.id),
            inArray(apifyParseStateTable.task_id, taskIds),
          ),
        )
        .where(eq(apifySnapshotTable.site_id, siteId))
        .groupBy(apifyParseStateTable.task_id, effStatus)
        .execute();
      for (const row of rows) {
        const counts = taskStateCounts[String(row.taskId)];
        const st = String(row.status);
        if (counts && st in counts) counts[st] = Number(row.c);
      }
    }
    // 分类分布：分类路径串 → 快照数；空分类单独计入 unclassified
    const categoryCounts: Record<string, number> = {};
    let unclassified = 0;
    for (const row of categoryRows) {
      if (!row.category) {
        unclassified = Number(row.c);
      } else {
        categoryCounts[row.category] = Number(row.c);
      }
    }
    return {
      urls: urlStats,
      snapshots: {
        total: snapshotCount,
        parseStatus: parseStatusCounts,
        parseTasks: taskStateCounts,
        categories: categoryCounts,
        unclassified,
      },
      diskBytes,
    };
  }

  /** 站点每日采集趋势（最近 days 天快照数，按 fetched_at 日期聚合） */
  async getSiteTrend(siteId: string, days = 14): Promise<{ date: string; count: number }[]> {
    const drizzle = await this.db.getDb();
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
    const dateExpr = sql<string>`substr(${apifySnapshotTable.fetched_at}, 1, 10)`;
    const rows = await drizzle
      .select({ date: dateExpr, c: count() })
      .from(apifySnapshotTable)
      .where(and(eq(apifySnapshotTable.site_id, siteId), sql`${apifySnapshotTable.fetched_at} >= ${cutoff}`))
      .groupBy(dateExpr)
      .orderBy(dateExpr)
      .execute();

    const map = new Map(rows.map((r) => [String(r.date), Number(r.c)]));
    const result: { date: string; count: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      result.push({ date: d, count: map.get(d) ?? 0 });
    }
    return result;
  }

  /**
   * 存量分类回填（幂等）：对 category 为空的行按 URL 重算分类。
   * 每次 run 开头调用，配置变更 / 新规则即时生效，历史数据自动补齐。
   */
  async backfillCategories(
    siteId: string,
    rules: CategoryRule[] | null,
  ): Promise<{ urlRows: number; snapshotRows: number }> {
    const drizzle = await this.db.getDb();
    const urlRows = await drizzle
      .select({ id: apifySiteUrlTable.id, url: apifySiteUrlTable.url })
      .from(apifySiteUrlTable)
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.category, ''),
        ),
      )
      .execute();
    const snapshotRows = await drizzle
      .select({ id: apifySnapshotTable.id, url: apifySnapshotTable.url })
      .from(apifySnapshotTable)
      .where(
        and(
          eq(apifySnapshotTable.site_id, siteId),
          eq(apifySnapshotTable.category, ''),
        ),
      )
      .execute();
    let urlUpdated = 0;
    for (const row of urlRows) {
      const cat = categorizeUrl(row.url, rules)?.category ?? '';
      if (!cat) continue;
      await drizzle
        .update(apifySiteUrlTable)
        .set({ category: cat, updated_at: now() })
        .where(eq(apifySiteUrlTable.id, row.id))
        .execute();
      urlUpdated++;
    }
    let snapshotUpdated = 0;
    for (const row of snapshotRows) {
      const cat = categorizeUrl(row.url, rules)?.category ?? '';
      if (!cat) continue;
      await drizzle
        .update(apifySnapshotTable)
        .set({ category: cat, updated_at: now() })
        .where(eq(apifySnapshotTable.id, row.id))
        .execute();
      snapshotUpdated++;
    }
    if (urlUpdated || snapshotUpdated) {
      this.logger.log(
        `分类回填: site=${siteId}, urls=${urlUpdated}, snapshots=${snapshotUpdated}`,
      );
    }
    return { urlRows: urlUpdated, snapshotRows: snapshotUpdated };
  }

  /** 按保留策略清理站点快照（run 收尾自动执行 + 手动 API） */
  async cleanupSnapshots(
    siteId: string,
    config: SiteConfig,
  ): Promise<{ deletedRows: number; deletedFiles: number }> {
    return this.snapshotService.cleanupByPolicy(siteId, config.snapshot);
  }

  /**
   * WARC 1.1 导出（流式）：全部快照打包为标准 WARC 文件（归档/留证）
   * 结构：warcinfo 记录 + 每个快照一条 response 记录（含重建的 HTTP 交换块）
   */
  async exportWarc(
    siteId: string,
    res: any,
    opts?: { since?: string; until?: string },
  ): Promise<void> {
    const pageSize = 200;
    let offset = 0;
    let written = 0;

    res.setHeader('content-type', 'application/warc');
    res.setHeader('content-disposition', `attachment; filename="site-${siteId}.warc"`);

    const warcDate = new Date().toISOString();
    const uuid = () => `urn:uuid:${randomUUID()}`;
    const writeHeader = (h: Record<string, string>, block: Buffer) => {
      let head = 'WARC/1.1\r\n';
      for (const [k, v] of Object.entries(h)) head += `${k}: ${v}\r\n`;
      head += `Content-Length: ${block.length}\r\n\r\n`;
      res.write(Buffer.concat([Buffer.from(head, 'utf-8'), block, Buffer.from('\r\n\r\n', 'utf-8')]));
    };

    // warcinfo
    const infoBlock = Buffer.from(
      `software: trade-crawlee/1.0 (self-hosted Apify console)\r\n` +
        `format: WARC File Format 1.1\r\n` +
        `source-site: ${siteId}\r\n` +
        `description: Whole-site snapshot export\r\n`,
      'utf-8',
    );
    writeHeader(
      {
        'WARC-Type': 'warcinfo',
        'WARC-Date': warcDate,
        'WARC-Record-ID': uuid(),
        'Content-Type': 'application/warc-fields',
      },
      infoBlock,
    );

    while (true) {
      const { rows } = await this.snapshotService.listSnapshots({
        siteId,
        offset,
        limit: pageSize,
      });
      if (!rows.length) break;

      for (const row of rows) {
        if (opts?.since && row.fetchedAt < opts.since) continue;
        if (opts?.until && row.fetchedAt > opts.until) continue;
        try {
          const abs = await this.snapshotService.resolveStoredPath(siteId, row.storedPath);
          const gz = await readFile(abs);
          const body = gunzipSync(gz);

          // 重建 HTTP 交换块（原始响应头的精简版存储 + 补 Content-Length/Content-Type）
          const headers = row.responseHeaders || {};
          let httpBlock = `HTTP/1.1 ${row.statusCode || 200} OK\r\n`;
          for (const [k, v] of Object.entries(headers)) {
            if (['content-length', 'transfer-encoding', 'content-encoding'].includes(k.toLowerCase())) continue;
            httpBlock += `${k}: ${v}\r\n`;
          }
          httpBlock += `Content-Length: ${body.length}\r\n`;
          if (row.mimeType) httpBlock += `Content-Type: ${row.mimeType}${row.charset ? `; charset=${row.charset}` : ''}\r\n`;
          httpBlock += '\r\n';
          const exchange = Buffer.concat([Buffer.from(httpBlock, 'utf-8'), body]);

          const digest = `sha256:${createHash('sha256').update(body).digest('base64').replace(/=+$/, '')}`;
          writeHeader(
            {
              'WARC-Type': 'response',
              'WARC-Target-URI': row.url,
              'WARC-Date': row.fetchedAt || warcDate,
              'WARC-Record-ID': uuid(),
              'WARC-Payload-Digest': digest,
              'Content-Type': 'application/http; msgtype=response',
            },
            exchange,
          );
          written++;
        } catch {
          // 单条失败跳过（文件缺失等）
        }
      }

      if (rows.length < pageSize) break;
      offset += rows.length;
    }

    res.end();
    this.logger.log(`WARC 导出完成: site=${siteId}, records=${written}`);
  }

  /** 批量重试失败 URL（failed → queued，立即到期） */
  async requeueFailed(siteId: string, limit = 500): Promise<number> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ id: apifySiteUrlTable.id })
      .from(apifySiteUrlTable)
      .where(and(eq(apifySiteUrlTable.site_id, siteId), eq(apifySiteUrlTable.status, 'failed')))
      .limit(limit)
      .execute();
    if (!rows.length) return 0;
    const ids = rows.map((r) => r.id);
    const result = await drizzle
      .update(apifySiteUrlTable)
      .set({ status: 'queued', next_fetch_at: '', retry_count: 0, error: '', updated_at: now() })
      .where(sql`id IN (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`)
      .execute();
    return result.rowsAffected;
  }

  /** 站点快照目录内文件数（磁盘校验用） */
  async countFilesOnDisk(siteId: string): Promise<number> {
    const root = await this.snapshotService.getSiteRoot(siteId);
    let count = 0;
    const walk = async (dir: string): Promise<void> => {
      let entries: any[];
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.isDirectory()) await walk(join(dir, e.name));
        else if (e.name.endsWith('.html.gz')) count++;
      }
    };
    await walk(root);
    return count;
  }
}
