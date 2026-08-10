/**
 * 快照存储服务（模块 A 产出 / 模块 B 消费）
 *
 * 职责：原始网页快照的落盘与索引
 * - 文件：data/snapshots/<siteId>/<yyyy>/<mm>/<sha256[0:2]>/<sha256>.html.gz
 * - 索引：apify_snapshot 表（sha256 全局唯一，同内容不重复落盘）
 * - 原子写：先临时文件后 rename，中断不产生半截文件
 * - 回放：按索引读取并解压返回原始字节
 */
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  mkdir,
  writeFile,
  rename,
  readFile,
  unlink,
  stat,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { eq, and, or, desc, asc, gt, count, sql, like, inArray, getTableColumns } from 'drizzle-orm';
import { apifySnapshotTable, apifyParseStateTable } from '../database/schema';
import { uid, now } from '../common/utils';

/**
 * LCS 行级 diff（仅返回删除行与新增行，不做逐字符细粒度对比）
 * 长度保护：单侧超过 2000 行时截断（快照对比场景足够）
 */
export function lcsDiff(
  a: string[],
  b: string[],
): { removed: string[]; added: string[] } {
  const n = a.length;
  const m = b.length;
  // DP：dp[i][j] = a[0..i) 与 b[0..j) 的 LCS 长度
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  // 回溯
  const removed: string[] = [];
  const added: string[] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      removed.push(a[i - 1]);
      i--;
    } else {
      added.push(b[j - 1]);
      j--;
    }
  }
  while (i > 0) removed.push(a[--i]);
  while (j > 0) added.push(b[--j]);
  // 回溯顺序是倒序，还原为文档顺序
  removed.reverse();
  added.reverse();
  // 输出保护：每类最多 300 行
  return {
    removed: removed.slice(0, 300),
    added: added.slice(0, 300),
  };
}

/** 快照写盘入参 */
export interface SnapshotInput {
  siteId: string;
  urlId: string;
  url: string;
  finalUrl: string;
  statusCode: number;
  mimeType: string;
  charset: string;
  /** 原始响应字节（gzip 前） */
  body: Buffer;
  /** 简化后的响应头（小写 key） */
  headers?: Record<string, string>;
  /** 快照抓取时间（ISO），默认当前时间 */
  fetchedAt?: string;
  /** 菜单分类路径串（由 URL 推导，空 = 未分类） */
  category?: string;
}

/** 快照索引行 */
export interface SnapshotRow {
  id: string;
  siteId: string;
  urlId: string;
  url: string;
  category: string;
  finalUrl: string;
  statusCode: number;
  mimeType: string;
  charset: string;
  sha256: string;
  size: number;
  gzSize: number;
  storedPath: string;
  responseHeaders: Record<string, string>;
  fetchedAt: string;
  version: number;
  parseStatus: string;
  parseError: string;
  parsedAt: string;
  datasetId: string;
  datasetItemId: string;
  createdAt: string;
  /** 按解析任务查询（taskId 过滤）时的任务状态/错误（惰性：无状态行 = pending） */
  parseTaskStatus?: string;
  parseTaskError?: string;
}

@Injectable()
export class SnapshotService {
  private readonly logger = new Logger(SnapshotService.name);

  constructor(private readonly db: DatabaseService) {}

  // ==================== 路径 ====================

  /** 快照仓库根目录：环境变量 > data/snapshots */
  async resolveSnapshotRoot(): Promise<string> {
    return (
      process.env.APIFY_SNAPSHOT_DIR ||
      resolve(process.cwd(), 'data', 'snapshots')
    );
  }

  /** 站点快照目录 data/snapshots/<siteId>/ */
  async getSiteRoot(siteId: string): Promise<string> {
    const root = await this.resolveSnapshotRoot();
    return join(root, siteId);
  }

  /** 由相对路径解析出绝对路径（仅限仓库根内） */
  async resolveStoredPath(siteId: string, storedPath: string): Promise<string> {
    const siteRoot = await this.getSiteRoot(siteId);
    const abs = join(siteRoot, storedPath);
    if (!abs.startsWith(siteRoot + '/')) {
      throw new Error('快照路径越权');
    }
    return abs;
  }

  // ==================== 写盘 ====================

  /**
   * 保存快照：sha256 内容去重 → 原子写盘 → 索引
   *
   * 同内容（sha256 已存在）不重复落盘，返回 { existing: true, snapshotId }；
   * 新内容落盘并插入索引行（version = 该 URL 已有快照数 + 1）。
   */
  async saveSnapshot(
    input: SnapshotInput,
  ): Promise<{ existing: boolean; snapshotId: string }> {
    const drizzle = await this.db.getDb();
    const sha256 = createHash('sha256').update(input.body).digest('hex');

    // 内容去重：已有同 hash 快照则复用（不重复写盘）
    const existing = await drizzle
      .select({ id: apifySnapshotTable.id })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.sha256, sha256))
      .limit(1)
      .execute();
    if (existing[0]) {
      return { existing: true, snapshotId: existing[0].id };
    }

    const gz = gzipSync(input.body, { level: 6 });
    const ts = now();
    const yyyyMm = ts.slice(0, 7); // yyyy-mm
    const relDir = `${yyyyMm.slice(0, 4)}/${yyyyMm.slice(5, 7)}/${sha256.slice(0, 2)}`;
    const fileName = `${sha256}.html.gz`;
    const relPath = `${relDir}/${fileName}`;

    const siteRoot = await this.getSiteRoot(input.siteId);
    const absDir = join(siteRoot, relDir);
    const absPath = join(siteRoot, relPath);
    const tmpPath = `${absPath}.tmp-${uid()}`;

    try {
      await mkdir(absDir, { recursive: true });
      await writeFile(tmpPath, gz);
      await rename(tmpPath, absPath);
    } catch (err) {
      await unlink(tmpPath).catch(() => {});
      throw err;
    }

    // 该 URL 已有快照数 + 1 = 新版本号
    const verRow = await drizzle
      .select({ c: count() })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.url_id, input.urlId))
      .execute();

    const snapshotId = uid();
    await drizzle
      .insert(apifySnapshotTable)
      .values({
        id: snapshotId,
        site_id: input.siteId,
        url_id: input.urlId,
        url: input.url,
        category: input.category ?? '',
        final_url: input.finalUrl || input.url,
        status_code: input.statusCode,
        mime_type: input.mimeType,
        charset: input.charset,
        sha256,
        size: input.body.length,
        gz_size: gz.length,
        stored_path: relPath,
        response_headers: JSON.stringify(input.headers ?? {}),
        fetched_at: input.fetchedAt || ts,
        version: (verRow[0]?.c ?? 0) + 1,
        parse_status: 'pending',
        created_at: ts,
        updated_at: ts,
      })
      .execute();

    this.logger.debug(
      `快照已保存: site=${input.siteId}, url=${input.url.slice(0, 80)}, ` +
        `sha=${sha256.slice(0, 12)}, size=${input.body.length}`,
    );
    return { existing: false, snapshotId };
  }

  /**
   * 仅索引导入（文件已由采集子进程写入磁盘）：
   * 内容去重 + 插入索引行，不重复写盘。返回 { existing, snapshotId }。
   */
  async insertIndexOnly(
    input: Omit<SnapshotInput, 'body'> & { sha256: string; size: number; gzSize: number; storedPath: string },
  ): Promise<{ existing: boolean; snapshotId: string }> {
    const drizzle = await this.db.getDb();

    // 内容去重：已有同 hash 快照则复用（不重复建索引）
    const existing = await drizzle
      .select({ id: apifySnapshotTable.id })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.sha256, input.sha256))
      .limit(1)
      .execute();
    if (existing[0]) {
      return { existing: true, snapshotId: existing[0].id };
    }

    const ts = input.fetchedAt || now();
    const verRow = await drizzle
      .select({ c: count() })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.url_id, input.urlId))
      .execute();

    const snapshotId = uid();
    await drizzle
      .insert(apifySnapshotTable)
      .values({
        id: snapshotId,
        site_id: input.siteId,
        url_id: input.urlId,
        url: input.url,
        category: input.category ?? '',
        final_url: input.finalUrl || input.url,
        status_code: input.statusCode,
        mime_type: input.mimeType,
        charset: input.charset,
        sha256: input.sha256,
        size: input.size,
        gz_size: input.gzSize,
        stored_path: input.storedPath,
        response_headers: JSON.stringify(input.headers ?? {}),
        fetched_at: ts,
        version: (verRow[0]?.c ?? 0) + 1,
        parse_status: 'pending',
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return { existing: false, snapshotId };
  }

  /** 按 sha256 查是否存在（内容去重） */
  async hasBySha256(sha256: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ id: apifySnapshotTable.id })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.sha256, sha256))
      .limit(1)
      .execute();
    return rows.length > 0;
  }

  // ==================== 读取 ====================

  /** 按 id 查索引行 */
  async getSnapshotById(id: string): Promise<SnapshotRow | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.id, id))
      .limit(1)
      .execute();
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  /** 读取快照原始内容（解压后字节），不存在抛 404 */
  async getSnapshotContent(id: string): Promise<{
    body: Buffer;
    row: SnapshotRow;
  }> {
    const row = await this.getSnapshotById(id);
    if (!row) throw new NotFoundException('快照不存在');
    const abs = await this.resolveStoredPath(row.siteId, row.storedPath);
    let gz: Buffer;
    try {
      gz = await readFile(abs);
    } catch {
      throw new NotFoundException(`快照文件缺失: ${row.storedPath}`);
    }
    return { body: gunzipSync(gz), row };
  }

  /** 快照列表（分页 + 筛选 + 游标） */
  async listSnapshots(filter: {
    siteId: string;
    parseStatus?: string;
    /** 在 parseStatus 基础上额外纳入 parse_status='failed'（解析失败重试场景） */
    parseFailedIncluded?: boolean;
    /** 解析任务过滤：按 apify_parse_state 查该任务状态（无行 = pending） */
    taskId?: string;
    /** 菜单分类过滤：分类路径串精确匹配；'__none__' = 未分类（category=''） */
    category?: string;
    offset?: number;
    limit?: number;
    /** 游标分页：只返回 id > cursor 的行（按 id 升序）。用于边处理边改状态的场景，避免 offset 跳行 */
    cursor?: string;
    /** 强制按 id 升序（游标分页要求全程同序；cursor 存在时已隐含） */
    orderById?: boolean;
  }): Promise<{ rows: SnapshotRow[]; total: number }> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifySnapshotTable.site_id, filter.siteId)];
    if (filter.category) {
      // 前缀匹配：树节点点击父分类时包含全部子分类（"工程建设" 含 "工程建设/招标计划/…"）
      conditions.push(
        filter.category === '__none__'
          ? eq(apifySnapshotTable.category, '')
          : like(apifySnapshotTable.category, `${filter.category}%`),
      );
    }
    // 任务态（COALESCE 惰性 pending）；无 taskId 时走快照 parse_status 列（= default 任务镜像）
    const effectiveStatus = filter.taskId
      ? sql<string>`COALESCE(${apifyParseStateTable.status}, 'pending')`
      : sql<string>`${apifySnapshotTable.parse_status}`;
    if (filter.parseStatus) {
      if (filter.parseFailedIncluded) {
        conditions.push(
          or(
            eq(effectiveStatus, filter.parseStatus),
            eq(effectiveStatus, 'failed'),
          ),
        );
      } else {
        conditions.push(eq(effectiveStatus, filter.parseStatus));
      }
    }
    if (filter.cursor)
      conditions.push(gt(apifySnapshotTable.id, filter.cursor));

    const baseQuery = drizzle
      .select(
        filter.taskId
          ? { ...getTableColumns(apifySnapshotTable), stateStatus: apifyParseStateTable.status, stateError: apifyParseStateTable.error }
          : { ...getTableColumns(apifySnapshotTable) },
      )
      .from(apifySnapshotTable)
      .$dynamic();
    if (filter.taskId) {
      baseQuery.leftJoin(
        apifyParseStateTable,
        and(
          eq(apifyParseStateTable.snapshot_id, apifySnapshotTable.id),
          eq(apifyParseStateTable.task_id, filter.taskId),
        ),
      );
    }
    // 计数查询与行查询同 join：parseStatus 条件可能引用 state 列（taskId 模式）
    const countQuery = drizzle
      .select({ c: count() })
      .from(apifySnapshotTable)
      .$dynamic();
    if (filter.taskId) {
      countQuery.leftJoin(
        apifyParseStateTable,
        and(
          eq(apifyParseStateTable.snapshot_id, apifySnapshotTable.id),
          eq(apifyParseStateTable.task_id, filter.taskId),
        ),
      );
    }
    const [rows, totalRows] = await Promise.all([
      baseQuery
        .where(and(...conditions))
        .orderBy(
          filter.orderById || filter.cursor
            ? asc(apifySnapshotTable.id) // 游标模式按 id 升序稳定翻页
            : desc(apifySnapshotTable.fetched_at),
        )
        .limit(filter.limit ?? 50)
        .offset(filter.offset ?? 0)
        .execute(),
      countQuery.where(and(...conditions)).execute(),
    ]);
    return {
      rows: rows.map((r) => this.mapRow(r)),
      total: totalRows[0]?.c ?? 0,
    };
  }

  /** 站点快照总数 */
  async countBySite(siteId: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ c: count() })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.site_id, siteId))
      .execute();
    return rows[0]?.c ?? 0;
  }

  /** 站点快照磁盘占用（估算：索引行 size 累加，未算 gzip 差） */
  async diskBytesBySite(siteId: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ s: sql<number>`COALESCE(SUM(size), 0)` })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.site_id, siteId))
      .execute();
    return Number(rows[0]?.s ?? 0);
  }

  /** 更新解析状态（模块 B 使用） */
  async updateParseStatus(
    id: string,
    parseStatus: string,
    extra?: { parseError?: string; datasetId?: string; datasetItemId?: string },
  ): Promise<void> {
    const drizzle = await this.db.getDb();
    await drizzle
      .update(apifySnapshotTable)
      .set({
        parse_status: parseStatus,
        parse_error: extra?.parseError ?? '',
        parsed_at: parseStatus === 'done' ? now() : '',
        dataset_id: extra?.datasetId ?? '',
        dataset_item_id: extra?.datasetItemId ?? '',
        updated_at: now(),
      })
      .where(eq(apifySnapshotTable.id, id))
      .execute();
  }

  // ==================== 版本 Diff ====================

  /** 对比两个快照的文本行差异（LCS），返回增减行与元数据 */
  async diffSnapshots(
    aId: string,
    bId: string,
  ): Promise<{
    a: SnapshotRow;
    b: SnapshotRow;
    removed: string[];
    added: string[];
    changed: boolean;
  } | null> {
    const [aRow, bRow] = [await this.getSnapshotById(aId), await this.getSnapshotById(bId)];
    if (!aRow || !bRow) return null;

    const aLines = await this.textLinesOf(aId);
    const bLines = await this.textLinesOf(bId);

    // 行数上限保护（大页面截断，避免 LCS 过慢）
    const MAX = 2000;
    const as = aLines.slice(0, MAX);
    const bs = bLines.slice(0, MAX);

    const { removed, added } = lcsDiff(as, bs);
    return {
      a: aRow,
      b: bRow,
      removed,
      added,
      changed: removed.length > 0 || added.length > 0,
    };
  }

  /** 快照文本行（charset 解码后按行切分） */
  private async textLinesOf(id: string): Promise<string[]> {
    try {
      const { body, row } = await this.getSnapshotContent(id);
      const charset = /^utf-?8$/i.test(row.charset || '') ? 'utf-8' : row.charset || 'utf-8';
      return body.toString(charset as BufferEncoding).split('\n');
    } catch {
      return [];
    }
  }

  // ==================== 保留策略清理 ====================

  /**
   * 按保留策略清理站点快照：
   * - keepVersionsPerUrl：每 URL 仅保留最新 N 版（按 version 降序）
   * - maxAgeDays：抓取时间超过 N 天的删除
   * 删除 = 索引行 + 磁盘文件（sha256 唯一，一行一文件）。
   */
  async cleanupByPolicy(
    siteId: string,
    policy: { keepVersionsPerUrl: number; maxAgeDays: number },
  ): Promise<{ deletedRows: number; deletedFiles: number }> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.site_id, siteId))
      .orderBy(apifySnapshotTable.version)
      .execute();

    const cutoff = new Date(Date.now() - policy.maxAgeDays * 86400000).toISOString();
    const deleteIds = new Set<string>();

    // 1. 版本超限：按 url_id 分组保留最新 N 版
    const versionCount = new Map<string, number>();
    for (const row of [...rows].reverse()) { // version 升序 → 反序 = 最新在前
      const count = (versionCount.get(row.url_id || '') ?? 0) + 1;
      versionCount.set(row.url_id || '', count);
      if (count > policy.keepVersionsPerUrl) deleteIds.add(row.id);
    }

    // 2. 超期
    for (const row of rows) {
      if (row.fetched_at && row.fetched_at < cutoff) deleteIds.add(row.id);
    }

    let deletedFiles = 0;
    if (deleteIds.size) {
      // 快照删除前先清其解析任务状态行（防孤儿）
      await drizzle
        .delete(apifyParseStateTable)
        .where(inArray(apifyParseStateTable.snapshot_id, [...deleteIds]))
        .execute();
      for (const row of rows) {
        if (!deleteIds.has(row.id)) continue;
        const abs = await this.resolveStoredPath(siteId, row.stored_path).catch(() => null);
        if (abs) {
          await unlink(abs).catch(() => {});
          deletedFiles++;
        }
        await drizzle
          .delete(apifySnapshotTable)
          .where(eq(apifySnapshotTable.id, row.id))
          .execute();
      }
      this.logger.log(
        `快照保留策略清理: site=${siteId}, rows=${deleteIds.size}, files=${deletedFiles}, ` +
          `keep=${policy.keepVersionsPerUrl}版/url, maxAge=${policy.maxAgeDays}天`,
      );
    }
    return { deletedRows: deleteIds.size, deletedFiles };
  }

  // ==================== 工具 ====================

  private mapRow(
    r: (typeof apifySnapshotTable.$inferSelect) & {
      stateStatus?: string | null;
      stateError?: string | null;
    },
  ): SnapshotRow {
    return {
      id: r.id,
      siteId: r.site_id,
      urlId: r.url_id ?? '',
      url: r.url,
      category: r.category ?? '',
      finalUrl: r.final_url ?? '',
      statusCode: r.status_code ?? 0,
      mimeType: r.mime_type ?? '',
      charset: r.charset ?? '',
      sha256: r.sha256,
      size: r.size ?? 0,
      gzSize: r.gz_size ?? 0,
      storedPath: r.stored_path,
      responseHeaders: JSON.parse(r.response_headers ?? '{}'),
      fetchedAt: r.fetched_at ?? '',
      version: r.version ?? 1,
      parseStatus: r.parse_status ?? 'pending',
      parseError: r.parse_error ?? '',
      parsedAt: r.parsed_at ?? '',
      datasetId: r.dataset_id ?? '',
      datasetItemId: r.dataset_item_id ?? '',
      createdAt: r.created_at ?? '',
      parseTaskStatus: r.stateStatus ?? undefined,
      parseTaskError: r.stateError ?? undefined,
    };
  }

  /**
   * 解析任务状态 upsert（每快照 × 每任务；唯一 (snapshot_id, task_id)）。
   * 失败只记日志不回抛（解析主流程不受状态写失败影响）。
   */
  async upsertParseTaskState(
    snapshotId: string,
    taskId: string,
    crawlerId: string,
    status: string,
    extra?: { datasetId?: string; datasetItemId?: string; error?: string },
  ): Promise<void> {
    try {
      const drizzle = await this.db.getDb();
      const ts = now();
      await drizzle
        .insert(apifyParseStateTable)
        .values({
          id: uid(),
          snapshot_id: snapshotId,
          task_id: taskId,
          crawler_id: crawlerId,
          status,
          dataset_id: extra?.datasetId ?? '',
          dataset_item_id: extra?.datasetItemId ?? '',
          error: extra?.error ?? '',
          created_at: ts,
          updated_at: ts,
        })
        .onConflictDoUpdate({
          target: [apifyParseStateTable.snapshot_id, apifyParseStateTable.task_id],
          set: {
            status,
            dataset_id: extra?.datasetId ?? '',
            dataset_item_id: extra?.datasetItemId ?? '',
            error: extra?.error ?? '',
            updated_at: ts,
          },
        })
        .execute();
    } catch (err) {
      this.logger.warn(
        `解析任务状态写入失败: snapshot=${snapshotId}, task=${taskId} — ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** 站点快照目录统计（供清理/排查） */
  async statSiteDir(siteId: string): Promise<{ dir: string; exists: boolean }> {
    const dir = await this.getSiteRoot(siteId);
    try {
      await stat(dir);
      return { dir, exists: true };
    } catch {
      return { dir, exists: false };
    }
  }
}
