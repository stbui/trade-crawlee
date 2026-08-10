/**
 * URL Frontier 服务（整站采集，模块 A）
 *
 * 职责：持久化 URL 队列（跨 run 存活）——规范化入队 / 到期取号 / 状态更新 / 统计
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, or, ne, lt, isNull, desc, count, sql } from 'drizzle-orm';
import { apifySiteUrlTable } from '../database/schema';
import { uid, now } from '../common/utils';

export type UrlStatus =
  | 'queued'
  | 'processing'
  | 'fetched'
  | 'failed'
  | 'skipped';

/** URL 规范化结果 */
export interface NormalizedUrl {
  url: string;
  urlNormalized: string;
}

export interface UrlRow {
  id: string;
  siteId: string;
  url: string;
  urlNormalized: string;
  status: string;
  depth: number;
  priority: number;
  referrer: string;
  category: string;
  redirectTo: string;
  lastSha256: string;
  lastFetchedAt: string;
  nextFetchAt: string;
  retryCount: number;
  maxRetries: number;
  error: string;
  discoveredAt: string;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class FrontierService {
  private readonly logger = new Logger(FrontierService.name);

  /** 待过滤的 URL 特征（链接提取时排除） */
  private static readonly SKIP_PROTOCOLS = ['javascript:', 'mailto:', 'tel:', 'data:', 'ftp:'];
  private static readonly TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
  /** 常见会话参数（值无意义，去重时剔除，防止同一页面多副本） */
  private static readonly SESSION_PARAMS = ['PHPSESSID', 'sessionid', 'sid', 'jsessionid', 'ASP.NET_SessionId', 'viewstate'];

  constructor(private readonly db: DatabaseService) {}

  // ==================== URL 规范化 ====================

  /**
   * URL 规范化：绝对化（base 补全）→ 去 fragment → 去追踪参数 → host 小写
   * 非法/不可抓取的 URL 返回 null
   */
  normalizeUrl(rawUrl: string, base?: string): NormalizedUrl | null {
    let url: string;
    try {
      url = base ? new URL(rawUrl, base).href : new URL(rawUrl).href;
    } catch {
      return null;
    }
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    if (FrontierService.SKIP_PROTOCOLS.some((p) => rawUrl.trim().toLowerCase().startsWith(p))) return null;

    // host 小写 + 默认端口折叠
    parsed.hostname = parsed.hostname.toLowerCase();
    if ((parsed.protocol === 'http:' && parsed.port === '80') ||
        (parsed.protocol === 'https:' && parsed.port === '443')) {
      parsed.port = '';
    }

    // 去 fragment
    parsed.hash = '';

    // 去追踪参数（utm_* 等）+ 常见会话参数
    for (const key of FrontierService.TRACKING_PARAMS) parsed.searchParams.delete(key);
    for (const key of FrontierService.SESSION_PARAMS) parsed.searchParams.delete(key);

    // 目录默认页折叠：/index.html|index.htm|index.php → /
    const path = parsed.pathname;
    if (/\/index\.(html?|php)$/i.test(path)) {
      parsed.pathname = path.replace(/\/index\.(html?|php)$/i, '/');
    }

    // 尾斜杠折叠（非根路径）：/a/ → /a（与 /a 视为同一资源）
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }

    return { url: parsed.href, urlNormalized: parsed.href };
  }

  /** 判断 URL 是否属于域名白名单（host 精确匹配或子域名） */
  isAllowed(url: string, allowedDomains: string[]): boolean {
    if (!allowedDomains.length) return true;
    try {
      const host = new URL(url).hostname.toLowerCase();
      return allowedDomains.some(
        (d) => host === d.toLowerCase() || host.endsWith('.' + d.toLowerCase()),
      );
    } catch {
      return false;
    }
  }

  // ==================== 入队 ====================

  /**
   * 批量入队（幂等）：已存在（site_id, url_normalized）跳过，不重置状态。
   * 返回实际新增数。
   */
  async enqueueUrls(
    siteId: string,
    entries: { url: string; depth?: number; referrer?: string; category?: string }[],
  ): Promise<number> {
    const drizzle = await this.db.getDb();
    const ts = now();
    if (entries.length === 0) return 0;

    // 批量 INSERT（单语句多 VALUES + ON CONFLICT DO NOTHING），
    // 替代逐条插入：N 条 URL = 1 次 DB 往返
    const values: typeof apifySiteUrlTable.$inferInsert[] = [];
    for (const entry of entries) {
      const norm = this.normalizeUrl(entry.url);
      if (!norm) continue;
      values.push({
        id: uid(),
        site_id: siteId,
        url: norm.url,
        url_normalized: norm.urlNormalized,
        status: 'queued',
        depth: entry.depth ?? 0,
        referrer: entry.referrer ?? '',
        category: entry.category ?? '',
        max_retries: 3,
        discovered_at: ts,
        created_at: ts,
        updated_at: ts,
      });
    }
    if (values.length === 0) return 0;

    try {
      const result = await drizzle
        .insert(apifySiteUrlTable)
        .values(values)
        .onConflictDoNothing({
          target: [apifySiteUrlTable.site_id, apifySiteUrlTable.url_normalized],
        })
        .execute();
      return result.rowsAffected ?? 0;
    } catch (err) {
      this.logger.warn(
        `批量入队失败: site=${siteId}, count=${values.length} — ${(err as Error).message}`,
      );
      // 回退逐条（冲突/参数异常场景），保证功能可用
      let added = 0;
      for (const v of values) {
        try {
          const r = await drizzle.insert(apifySiteUrlTable).values(v).onConflictDoNothing({
            target: [apifySiteUrlTable.site_id, apifySiteUrlTable.url_normalized],
          }).execute();
          if (r.rowsAffected > 0) added++;
        } catch { /* 单条失败跳过 */ }
      }
      return added;
    }
  }

  // ==================== 取号 ====================

  /**
   * 回收卡死的 processing 行：状态为 processing 且 updated_at 超过 staleMs 的
   * 行（宿主崩溃/子进程被杀/导入中断遗留）重新置回 queued，避免永久停爬。
   */
  async reclaimStaleProcessing(siteId: string, staleMs = 30 * 60_000): Promise<number> {
    const drizzle = await this.db.getDb();
    const cutoff = new Date(Date.now() - staleMs).toISOString();
    const result = await drizzle
      .update(apifySiteUrlTable)
      .set({ status: 'queued', updated_at: now() })
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.status, 'processing'),
          lt(apifySiteUrlTable.updated_at, cutoff),
        ),
      )
      .returning({ id: apifySiteUrlTable.id })
      .execute();
    if (result.length > 0) {
      this.logger.warn(`回收卡死 processing 行: site=${siteId}, count=${result.length}`);
    }
    return result.length;
  }

  /**
   * 取到期 URL 批次（原子取号）：
   * - status=queued 且（next_fetch_at 为空 或 <= now）
   * - status=failed 且 retry_count < max_retries 且 next_fetch_at <= now（跨 run 重试）
   * - fetched：到期重抓（refreshIntervalDays 设置的下次抓取时间已过；空串 = 不重抓）
   *
   * 单条 `UPDATE ... WHERE id IN (SELECT ...) RETURNING *` 原子完成
   * 取号 + 标记 processing，并发 run 不会取到同一批（隐式事务串行化）。
   */
  async getDueUrls(
    siteId: string,
    limit: number,
    nowIso?: string,
  ): Promise<UrlRow[]> {
    const drizzle = await this.db.getDb();
    const ts = nowIso || now();

    const claimSql = sql`
      id IN (
        SELECT id FROM ${apifySiteUrlTable}
        WHERE ${and(
          eq(apifySiteUrlTable.site_id, siteId),
          or(
            and(
              eq(apifySiteUrlTable.status, 'queued'),
              or(
                isNull(apifySiteUrlTable.next_fetch_at),
                lt(apifySiteUrlTable.next_fetch_at, ts),
                eq(apifySiteUrlTable.next_fetch_at, ''),
              ),
            ),
            and(
              eq(apifySiteUrlTable.status, 'failed'),
              sql`${apifySiteUrlTable.retry_count} < ${apifySiteUrlTable.max_retries}`,
              lt(apifySiteUrlTable.next_fetch_at, ts),
            ),
            and(
              eq(apifySiteUrlTable.status, 'fetched'),
              sql`${apifySiteUrlTable.next_fetch_at} != ''`,
              lt(apifySiteUrlTable.next_fetch_at, ts),
            ),
          ),
        )}
        ORDER BY ${desc(apifySiteUrlTable.priority)}, ${apifySiteUrlTable.discovered_at}
        LIMIT ${limit}
      )
    `;

    const updated = await drizzle
      .update(apifySiteUrlTable)
      .set({ status: 'processing', updated_at: ts })
      .where(claimSql)
      .returning()
      .execute();

    return updated.map((r) => this.mapRow(r));
  }

  // ==================== 状态更新 ====================

  /** 抓取成功：更新 fetched + 内容 hash + 下次到期时间 */
  async markFetched(
    siteId: string,
    urlNormalized: string,
    opts: {
      sha256: string;
      redirectTo?: string;
      fetchedAt?: string;
      refreshIntervalDays?: number;
    },
  ): Promise<void> {
    const drizzle = await this.db.getDb();
    const ts = opts.fetchedAt || now();
    const nextFetchAt =
      opts.refreshIntervalDays && opts.refreshIntervalDays > 0
        ? new Date(new Date(ts).getTime() + opts.refreshIntervalDays * 86400000).toISOString()
        : '';
    await drizzle
      .update(apifySiteUrlTable)
      .set({
        status: 'fetched',
        last_sha256: opts.sha256,
        redirect_to: opts.redirectTo ?? '',
        last_fetched_at: ts,
        next_fetch_at: nextFetchAt,
        retry_count: 0,
        error: '',
        updated_at: ts,
      })
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.url_normalized, urlNormalized),
        ),
      )
      .execute();
  }

  /** 抓取失败：累加重试计数，安排下次重试时间（指数退避） */
  async markFailed(
    siteId: string,
    urlNormalized: string,
    error: string,
    opts?: { maxRetries?: number; retryDelayMs?: number },
  ): Promise<void> {
    const drizzle = await this.db.getDb();
    const ts = now();
    const row = await drizzle
      .select({ retryCount: apifySiteUrlTable.retry_count, maxRetries: apifySiteUrlTable.max_retries })
      .from(apifySiteUrlTable)
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.url_normalized, urlNormalized),
        ),
      )
      .limit(1)
      .execute();
    if (!row[0]) return;
    const retryCount = (row[0].retryCount ?? 0) + 1;
    const maxRetries = opts?.maxRetries ?? row[0].maxRetries ?? 3;
    const backoffMs = (opts?.retryDelayMs ?? 300000) * Math.pow(2, Math.min(retryCount, 5));
    const nextFetchAt = new Date(Date.now() + backoffMs).toISOString();
    await drizzle
      .update(apifySiteUrlTable)
      .set({
        status: retryCount >= maxRetries ? 'failed' : 'queued',
        retry_count: retryCount,
        max_retries: maxRetries,
        error: error.slice(0, 500),
        next_fetch_at: nextFetchAt,
        updated_at: ts,
      })
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.url_normalized, urlNormalized),
        ),
      )
      .execute();
  }

  /** 回退为 queued（本批未处理的 URL：reclaim 跳过/子进程异常），立即到期重试 */
  /**
   * 重新入队（默认立即；backoffMs > 0 时设置下次抓取时间做退避，
   * 防止失败 URL 无限热循环）
   */
  async requeue(siteId: string, urlNormalized: string, backoffMs = 0): Promise<void> {
    const drizzle = await this.db.getDb();
    const nextFetch = backoffMs > 0
      ? new Date(Date.now() + backoffMs).toISOString()
      : '';
    await drizzle
      .update(apifySiteUrlTable)
      .set({ status: 'queued', next_fetch_at: nextFetch, updated_at: now() })
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.url_normalized, urlNormalized),
          eq(apifySiteUrlTable.status, 'processing'),
        ),
      )
      .execute();
  }

  /** 策略跳过（域名外/robots 禁止等） */
  async markSkipped(siteId: string, urlNormalized: string, reason: string): Promise<void> {
    const drizzle = await this.db.getDb();
    await drizzle
      .update(apifySiteUrlTable)
      .set({ status: 'skipped', error: reason.slice(0, 500), updated_at: now() })
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.url_normalized, urlNormalized),
        ),
      )
      .execute();
  }

  /** 全量模式：重置全部非 fetched 行（failed/skipped/processing → queued，立即到期） */
  async resetForFullCrawl(siteId: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .update(apifySiteUrlTable)
      .set({
        status: 'queued',
        next_fetch_at: '',
        retry_count: 0,
        error: '',
        updated_at: now(),
      })
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          // 全部重置（含 fetched → 全量重抓）；processing 行不动（并发 run 正在处理）
          ne(apifySiteUrlTable.status, 'processing'),
        ),
      )
      .execute();
    return result.rowsAffected;
  }

  // ==================== 查询 ====================

  async getStats(siteId: string): Promise<Record<string, number>> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({
        status: apifySiteUrlTable.status,
        c: count(),
      })
      .from(apifySiteUrlTable)
      .where(eq(apifySiteUrlTable.site_id, siteId))
      .groupBy(apifySiteUrlTable.status)
      .execute();
    const stats: Record<string, number> = { total: 0 };
    for (const r of rows) {
      stats[r.status] = Number(r.c);
      stats.total += Number(r.c);
    }
    return stats;
  }

  async listUrls(
    siteId: string,
    filter: { status?: string; offset?: number; limit?: number },
  ): Promise<{ rows: UrlRow[]; total: number }> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifySiteUrlTable.site_id, siteId)];
    if (filter.status) conditions.push(eq(apifySiteUrlTable.status, filter.status));

    const [rows, totalRows] = await Promise.all([
      drizzle
        .select()
        .from(apifySiteUrlTable)
        .where(and(...conditions))
        .orderBy(desc(apifySiteUrlTable.discovered_at))
        .limit(filter.limit ?? 50)
        .offset(filter.offset ?? 0)
        .execute(),
      drizzle
        .select({ c: count() })
        .from(apifySiteUrlTable)
        .where(and(...conditions))
        .execute(),
    ]);
    return {
      rows: rows.map((r) => this.mapRow(r)),
      total: totalRows[0]?.c ?? 0,
    };
  }

  /** 按规范化 URL 查找行（导入 manifest 时定位 url_id） */
  async findByNormalized(
    siteId: string,
    urlNormalized: string,
  ): Promise<UrlRow | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifySiteUrlTable)
      .where(
        and(
          eq(apifySiteUrlTable.site_id, siteId),
          eq(apifySiteUrlTable.url_normalized, urlNormalized),
        ),
      )
      .limit(1)
      .execute();
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  private mapRow(r: typeof apifySiteUrlTable.$inferSelect): UrlRow {
    return {
      id: r.id,
      siteId: r.site_id,
      url: r.url,
      urlNormalized: r.url_normalized,
      status: r.status,
      depth: r.depth ?? 0,
      priority: r.priority ?? 0,
      referrer: r.referrer ?? '',
      category: r.category ?? '',
      redirectTo: r.redirect_to ?? '',
      lastSha256: r.last_sha256 ?? '',
      lastFetchedAt: r.last_fetched_at ?? '',
      nextFetchAt: r.next_fetch_at ?? '',
      retryCount: r.retry_count ?? 0,
      maxRetries: r.max_retries ?? 3,
      error: r.error ?? '',
      discoveredAt: r.discovered_at ?? '',
      createdAt: r.created_at ?? '',
      updatedAt: r.updated_at ?? '',
    };
  }
}
