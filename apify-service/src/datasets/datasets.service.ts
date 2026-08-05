/**
 * Dataset 领域服务
 *
 * 职责：数据集 CRUD / 数据条目管理 / 过期清理 / 导出
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, asc, sql, count } from 'drizzle-orm';
import * as crypto from 'crypto';
import {
  apifyDatasetTable, apifyDatasetItemTable, apifyRunTable,
} from '../database/schema';
import { uid, now, safeJson, sortObjectKeys } from '../common/utils';

export interface DatasetResult {
  id: string; name: string; actorId: string; description: string;
  itemCount: number; cleaned: boolean;
  createdAt: string; updatedAt: string;
}

export interface DatasetItemResult {
  id: string; datasetId: string; data: Record<string, unknown>;
  index: number; createdAt: string;
}

@Injectable()
export class DatasetService {
  private readonly logger = new Logger(DatasetService.name);

  constructor(private readonly db: DatabaseService) {}

  async getDatasetList(filter?: { actorId?: string; offset?: number; limit?: number }): Promise<DatasetResult[]> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyDatasetTable.cleaned, 0)];
    if (filter?.actorId) conditions.push(eq(apifyDatasetTable.actor_id, filter.actorId));
    let query = drizzle.select().from(apifyDatasetTable)
      .where(and(...conditions)).orderBy(desc(apifyDatasetTable.created_at)).$dynamic();
    if (filter?.limit) query = query.limit(filter.limit).offset(filter?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => ({
      id: r.id, name: r.name ?? '', actorId: r.actor_id ?? '',
      description: '', itemCount: r.item_count ?? 0,
      cleaned: r.cleaned === 1, createdAt: r.created_at ?? '', updatedAt: r.created_at ?? '',
    }));
  }

  async getDatasetCount(filter?: { actorId?: string }): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyDatasetTable.cleaned, 0)];
    if (filter?.actorId) conditions.push(eq(apifyDatasetTable.actor_id, filter.actorId));
    const result = await drizzle
      .select({ count: count() })
      .from(apifyDatasetTable)
      .where(and(...conditions))
      .execute();
    return result[0]?.count ?? 0;
  }

  async createDataset(data: { name: string; actorId?: string; crawlerId?: string; description?: string }): Promise<DatasetResult> {
    const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    await drizzle.insert(apifyDatasetTable).values({
      id, name: data.name, actor_id: data.actorId ?? '',
      crawler_id: data.crawlerId ?? '',
      item_count: 0, cleaned: 0, created_at: ts,
    }).execute();
    return (await this.getDatasetById(id))!;
  }

  /** 按 name 查找（getOrCreate 幂等用） */
  async getDatasetByName(name: string): Promise<DatasetResult | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyDatasetTable)
      .where(and(eq(apifyDatasetTable.name, name), eq(apifyDatasetTable.cleaned, 0)))
      .limit(1).execute();
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id, name: r.name ?? '', actorId: r.actor_id ?? '', description: '',
      itemCount: r.item_count ?? 0, cleaned: r.cleaned === 1,
      createdAt: r.created_at ?? '', updatedAt: r.created_at ?? '',
    };
  }

  async getDatasetById(id: string): Promise<DatasetResult | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyDatasetTable)
      .where(eq(apifyDatasetTable.id, id)).execute();
    if (!rows[0] || rows[0].cleaned) return null;
    const r = rows[0];
    return {
      id: r.id, name: r.name ?? '', actorId: r.actor_id ?? '', description: '',
      itemCount: r.item_count ?? 0, cleaned: r.cleaned === 1,
      createdAt: r.created_at ?? '', updatedAt: r.created_at ?? '',
    };
  }

  async getDatasetStats(id: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const [itemCount, sizeRows, dsRow] = await Promise.all([
      this.getDatasetItemCount(id),
      drizzle.select({ size: sql<string>`SUM(LENGTH(data))` })
        .from(apifyDatasetItemTable).where(eq(apifyDatasetItemTable.dataset_id, id)).execute(),
      drizzle.select({ created_at: apifyDatasetTable.created_at })
        .from(apifyDatasetTable).where(eq(apifyDatasetTable.id, id)).execute(),
    ]);
    const totalBytes = parseInt(sizeRows[0]?.size || '0', 10);
    return { itemCount, storageBytes: totalBytes, readCount: 0, writeCount: itemCount, createdAt: dsRow[0]?.created_at ?? '' };
  }

  async cleanDatasetItems(id: string, fields?: string[], removeMissing?: boolean): Promise<boolean> {
    // TODO: 实现批量字段清理
    return true;
  }

  async deleteDataset(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyDatasetItemTable).where(eq(apifyDatasetItemTable.dataset_id, id)).execute();
    this.logger.log(`数据集 ${id} 物理删除完成`);
    await drizzle.update(apifyDatasetTable).set({ cleaned: 1, item_count: 0 })
      .where(eq(apifyDatasetTable.id, id)).execute();
    return true;
  }

  async cleanExpiredDatasets(retentionDays: number = 30): Promise<number> {
    const drizzle = await this.db.getDb();
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
    const expired = await drizzle.select({ id: apifyDatasetTable.id })
      .from(apifyDatasetTable).where(and(eq(apifyDatasetTable.cleaned, 1), sql`${apifyDatasetTable.created_at} < ${cutoff}`)).execute();
    let cleaned = 0;
    for (const ds of expired) {
      await drizzle.delete(apifyDatasetItemTable).where(eq(apifyDatasetItemTable.dataset_id, ds.id)).execute();
      await drizzle.delete(apifyDatasetTable).where(eq(apifyDatasetTable.id, ds.id)).execute();
      cleaned++;
    }
    if (cleaned > 0) this.logger.log(`过期清理: 删除 ${cleaned} 个过期数据集（${retentionDays} 天前）`);
    return cleaned;
  }

  async getDatasetItems(id: string, opts?: { offset?: number; limit?: number; desc?: boolean }): Promise<DatasetItemResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyDatasetItemTable)
      .where(eq(apifyDatasetItemTable.dataset_id, id))
      .orderBy(opts?.desc ? desc(apifyDatasetItemTable.index) : asc(apifyDatasetItemTable.index))
      .$dynamic();
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => ({
      id: r.id, datasetId: r.dataset_id, data: safeJson(r.data, {}),
      index: r.index ?? 0, createdAt: r.created_at ?? '',
    }));
  }

  async getDatasetItemCount(id: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle.select({ count: count() })
      .from(apifyDatasetItemTable).where(eq(apifyDatasetItemTable.dataset_id, id)).execute();
    return result[0]?.count ?? 0;
  }

  async appendDatasetItem(id: string, data: any, runId?: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const raw = JSON.stringify(data);
    const sorted = JSON.stringify(sortObjectKeys(data));
    const hash = crypto.createHash('sha256').update(sorted).digest('hex');

    const existing = await drizzle.select({ itemId: apifyDatasetItemTable.id })
      .from(apifyDatasetItemTable)
      .where(and(eq(apifyDatasetItemTable.dataset_id, id), eq(apifyDatasetItemTable.hash, hash)))
      .limit(1).execute();
    if (existing[0]) return null;

    const itemId = uid();
    const ts = now();
    const maxIdx = await drizzle.select({ max: sql<number>`MAX(${apifyDatasetItemTable.index})` })
      .from(apifyDatasetItemTable).where(eq(apifyDatasetItemTable.dataset_id, id)).execute();
    const index = (maxIdx[0]?.max ?? -1) + 1;

    await drizzle.insert(apifyDatasetItemTable).values({
      id: itemId, dataset_id: id, data: raw, hash, index, created_at: ts,
    }).execute();
    await drizzle.update(apifyDatasetTable).set({ item_count: sql`item_count + 1` })
      .where(eq(apifyDatasetTable.id, id)).execute();
    // 同步更新对应运行（当前推送的 run）的 items_count
    if (runId) {
      await drizzle.update(apifyRunTable)
        .set({ items_count: sql`items_count + 1` })
        .where(eq(apifyRunTable.id, runId))
        .execute();
    }
    return { id: itemId, datasetId: id, data, index, createdAt: ts };
  }
}
