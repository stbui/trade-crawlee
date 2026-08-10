/**
 * 附件服务（下载 worker）
 *
 * 职责：附件记录写入（解析阶段识别）、列表查询、pending 批量下载落盘
 * （data/attachments/<crawlerId>/<yyyy>/<hash12>-<name>，stored_path 相对附件根目录）。
 * 下载为纯 Node fetch（不经过采集 frontier/域名白名单），带 Referer 与 UA。
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { apifyAttachmentTable, apifyCrawlerTable } from '../database/schema';
import { and, eq, desc, count, sql, like } from 'drizzle-orm';
import { uid, now } from '../common/utils';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve as resolvePath, dirname } from 'node:path';
import type { ScannedAttachment } from './attachment-scan';

export type AttachmentStatus = 'pending' | 'downloading' | 'done' | 'failed';

/** 单文件大小上限默认（MB，crawler.attachment_max_mb 可覆盖） */
const DEFAULT_MAX_FILE_SIZE_MB = 200;
/** 下载超时（秒） */
const DOWNLOAD_TIMEOUT_MS = 60_000;
const UA = 'trade-crawlee/1.0';

@Injectable()
export class AttachmentService {
  private readonly logger = new Logger(AttachmentService.name);
  /** 每 crawler 下载中标记（防解析 run 与手动触发并发重复下载） */
  private readonly inflight = new Set<string>();

  constructor(private readonly db: DatabaseService) {}

  /** 附件根目录：环境变量 > data/attachments */
  private rootDir(): string {
    return process.env.APIFY_ATTACHMENT_DIR || resolvePath(process.cwd(), 'data', 'attachments');
  }

  /** 相对 stored_path → 绝对路径（shared/ 前缀 = 全局共享目录；否则站点目录） */
  async resolveStoredPath(crawlerId: string, storedPath: string): Promise<string> {
    if (storedPath.startsWith('shared/')) return resolvePath(this.rootDir(), storedPath);
    return resolvePath(this.rootDir(), crawlerId, storedPath);
  }

  /** 解析阶段调用：识别到的附件批量落库（幂等：同 crawler+snapshot+url 忽略） */
  async recordAttachments(input: {
    crawlerId: string;
    snapshotId: string;
    datasetItemId: string;
    sourceUrl: string;
    found: ScannedAttachment[];
  }): Promise<void> {
    if (!input.found.length) return;
    const drizzle = await this.db.getDb();
    const ts = now();
    for (const a of input.found) {
      await drizzle
        .insert(apifyAttachmentTable)
        .values({
          id: uid(),
          crawler_id: input.crawlerId,
          snapshot_id: input.snapshotId,
          dataset_item_id: input.datasetItemId,
          url: a.url,
          name: a.name,
          source_url: input.sourceUrl,
          status: 'pending',
          created_at: ts,
          updated_at: ts,
        })
        .onConflictDoNothing()
        .execute();
    }
  }

  /** 附件列表（status 筛选 + 关键字搜索文件名/URL） */
  async list(
    crawlerId: string,
    filter?: { status?: string; search?: string; offset?: number; limit?: number },
  ): Promise<{ items: any[]; total: number }> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyAttachmentTable.crawler_id, crawlerId)];
    if (filter?.status) conditions.push(eq(apifyAttachmentTable.status, filter.status));
    if (filter?.search) {
      conditions.push(
        sql`(LOWER(${apifyAttachmentTable.name}) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(${apifyAttachmentTable.url}) LIKE ${`%${filter.search.toLowerCase()}%`})`,
      );
    }
    const where = and(...conditions);
    const [countRow] = await drizzle
      .select({ cnt: count() })
      .from(apifyAttachmentTable)
      .where(where)
      .execute();
    const rows = await drizzle
      .select()
      .from(apifyAttachmentTable)
      .where(where)
      .orderBy(desc(apifyAttachmentTable.created_at))
      .offset(filter?.offset ?? 0)
      .limit(filter?.limit ?? 50)
      .execute();
    return { items: rows.map(this.mapRow), total: Number(countRow?.cnt) ?? 0 };
  }

  private mapRow(r: any) {
    return {
      id: r.id,
      crawlerId: r.crawler_id,
      snapshotId: r.snapshot_id,
      datasetItemId: r.dataset_item_id,
      url: r.url,
      name: r.name,
      sourceUrl: r.source_url,
      storedPath: r.stored_path,
      size: Number(r.size) || 0,
      mimeType: r.mime_type ?? '',
      status: r.status,
      error: r.error ?? '',
      downloadedAt: r.downloaded_at ?? '',
      createdAt: r.created_at,
    };
  }

  /** 单条查询（文件下载校验用） */
  async getById(crawlerId: string, id: string): Promise<any | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyAttachmentTable)
      .where(and(eq(apifyAttachmentTable.crawler_id, crawlerId), eq(apifyAttachmentTable.id, id)))
      .limit(1)
      .execute();
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  /** 批量下载 pending 附件（并发 3 + 间隔 300ms；同 crawler 进行中时直接跳过） */
  async downloadPending(crawlerId: string, opts: { limit?: number } = {}): Promise<{ downloaded: number; failed: number; skipped: number }> {
    if (this.inflight.has(crawlerId)) {
      this.logger.warn(`附件下载已在运行，跳过: crawler=${crawlerId}`);
      return { downloaded: 0, failed: 0, skipped: 0 };
    }
    this.inflight.add(crawlerId);
    const stats = { downloaded: 0, failed: 0, skipped: 0 };
    try {
      const drizzle = await this.db.getDb();
      const rows = await drizzle
        .select()
        .from(apifyAttachmentTable)
        .where(and(eq(apifyAttachmentTable.crawler_id, crawlerId), eq(apifyAttachmentTable.status, 'pending')))
        .orderBy(apifyAttachmentTable.created_at)
        .limit(opts.limit ?? 50)
        .execute();
      if (!rows.length) return stats;

      // 站点级大小上限（MB）→ 字节
      const [crawlerRow] = await drizzle
        .select({ max_mb: apifyCrawlerTable.attachment_max_mb })
        .from(apifyCrawlerTable)
        .where(eq(apifyCrawlerTable.id, crawlerId))
        .execute();
      const maxBytes = (Number(crawlerRow?.max_mb) || DEFAULT_MAX_FILE_SIZE_MB) * 1024 * 1024;

      const CONCURRENCY = 3;
      let next = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, rows.length) }, async () => {
        while (next < rows.length) {
          const row = rows[next++];
          await this.sleep(300); // 站点头，防触发反爬
          const r = await this.downloadOne(row, maxBytes);
          if (r === 'done') stats.downloaded++;
          else if (r === 'failed') stats.failed++;
          else stats.skipped++;
        }
      });
      await Promise.all(workers);
      this.logger.log(`附件下载完成: crawler=${crawlerId}, batch=${rows.length}, done=${stats.downloaded}, failed=${stats.failed}, skipped=${stats.skipped}`);
      return stats;
    } finally {
      this.inflight.delete(crawlerId);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  private async downloadOne(row: any, maxBytes: number): Promise<'done' | 'failed' | 'skipped'> {
    const drizzle = await this.db.getDb();
    const ts = now();
    await drizzle
      .update(apifyAttachmentTable)
      .set({ status: 'downloading', updated_at: ts })
      .where(eq(apifyAttachmentTable.id, row.id))
      .execute();
    try {
      const res = await fetch(row.url, {
        headers: { 'User-Agent': UA, Referer: row.source_url || row.url },
        redirect: 'follow',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const declared = Number(res.headers.get('content-length') || 0);
      if (declared > maxBytes) throw new Error(`文件超过大小上限（${Math.round(declared / 1024 / 1024)}MB > ${Math.round(maxBytes / 1024 / 1024)}MB），已跳过`);

      const name = this.pickFilename(res, row.name);
      const { size, sha256, tempAbs } = await this.storeTempFile(row.crawler_id, row.url, name, res.body, maxBytes);

      // SHA256 全局去重：共享目录已存在同内容文件 → 复用，删除本文件
      const sharedRel = `shared/${sha256.slice(0, 2)}/${sha256}-${name}`;
      const existing = await this.findSharedBySha(sha256);
      let storedPath: string;
      if (existing) {
        await unlink(tempAbs).catch(() => {});
        storedPath = existing;
        this.logger.log(`附件内容去重命中: sha256=${sha256.slice(0, 12)}…, 复用 ${storedPath}`);
      } else {
        const destAbs = resolvePath(this.rootDir(), sharedRel);
        await mkdir(dirname(destAbs), { recursive: true });
        await rename(tempAbs, destAbs);
        storedPath = sharedRel;
      }

      await drizzle
        .update(apifyAttachmentTable)
        .set({
          status: 'done',
          stored_path: storedPath,
          sha256,
          size: declared || size,
          mime_type: (res.headers.get('content-type') || '').split(';')[0].trim(),
          downloaded_at: ts,
          updated_at: ts,
        })
        .where(eq(apifyAttachmentTable.id, row.id))
        .execute();
      return 'done';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await drizzle
        .update(apifyAttachmentTable)
        .set({ status: 'failed', error: msg.slice(0, 500), updated_at: now() })
        .where(eq(apifyAttachmentTable.id, row.id))
        .execute();
      return 'failed';
    }
  }

  /** 查共享目录是否已有同内容文件（sha256 命中） */
  private async findSharedBySha(sha256: string): Promise<string | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ stored_path: apifyAttachmentTable.stored_path })
      .from(apifyAttachmentTable)
      .where(and(eq(apifyAttachmentTable.sha256, sha256), eq(apifyAttachmentTable.status, 'done'), like(apifyAttachmentTable.stored_path, 'shared/%')))
      .limit(1)
      .execute();
    return rows[0]?.stored_path || null;
  }

  /** 文件名：content-disposition > URL 推导；清理非法字符 */
  private pickFilename(res: Response, fallback: string): string {
    const cd = res.headers.get('content-disposition') || '';
    const m = cd.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
    let name = '';
    if (m) {
      try {
        name = decodeURIComponent(m[1].trim().replace(/"/g, ''));
      } catch {
        name = m[1].trim().replace(/"/g, '');
      }
    }
    name = name || fallback || 'attachment';
    return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, '_').slice(0, 200) || 'attachment';
  }

  /** 流式下载到临时文件（站点内缓存目录），返回实际大小 + 内容 sha256 + 临时绝对路径 */
  private async storeTempFile(
    crawlerId: string,
    url: string,
    name: string,
    body: ReadableStream<Uint8Array>,
    maxBytes: number,
  ): Promise<{ size: number; sha256: string; tempAbs: string }> {
    const hash = createHash('sha256');
    const tmpRel = `tmp/${crawlerId}/${new Date().toISOString().slice(0, 10)}-${name}`;
    const abs = resolvePath(this.rootDir(), tmpRel);
    await mkdir(dirname(abs), { recursive: true });

    const chunks: Buffer[] = [];
    let total = 0;
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new Error('下载超过大小上限，已中止');
      hash.update(value);
      chunks.push(Buffer.from(value));
    }
    await writeFile(abs, Buffer.concat(chunks));
    return { size: total, sha256: hash.digest('hex'), tempAbs: abs };
  }
}
