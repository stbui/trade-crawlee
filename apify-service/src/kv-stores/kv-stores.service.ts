/**
 * KV Store 领域服务
 *
 * 职责：KV 存储 CRUD
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, sql, count } from 'drizzle-orm';
import { apifyKvStoreTable } from '../database/schema';
import { uid, now } from '../common/utils';

export interface KvEntryResult {
  storeId: string; storeName: string; actorId: string;
  key: string; value: string; contentType: string;
  createdAt: string; updatedAt: string;
}

@Injectable()
export class KvStoreService {
  private readonly logger = new Logger(KvStoreService.name);

  constructor(private readonly db: DatabaseService) {}

  async getKvStoreList(actorId?: string): Promise<KvEntryResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyKvStoreTable).$dynamic();
    if (actorId) query = query.where(eq(apifyKvStoreTable.actor_id, actorId));
    query = query.orderBy(desc(apifyKvStoreTable.updated_at));
    const rows = await query.execute();
    return rows.map((r) => ({
      storeId: r.id, storeName: r.name ?? '', actorId: r.actor_id ?? '',
      key: r.key, value: r.value ?? '', contentType: r.content_type ?? 'json',
      createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '',
    }));
  }

  async getKvStoreGrouped(limit?: number, offset?: number): Promise<any> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select({
      id: apifyKvStoreTable.id,
      name: apifyKvStoreTable.name,
      key: apifyKvStoreTable.key,
      value: apifyKvStoreTable.value,
      createdAt: apifyKvStoreTable.created_at,
      updatedAt: apifyKvStoreTable.updated_at,
    }).from(apifyKvStoreTable)
      .orderBy(desc(apifyKvStoreTable.updated_at)).$dynamic();
    if (limit) query = query.limit(limit);
    if (offset) query = query.offset(offset);
    const rows = await query.execute();
    const map = new Map<string, { storeName: string; keys: string[]; createdAt: string; updatedAt: string; storageBytes: number }>();
    for (const r of rows) {
      if (!map.has(r.id)) {
        map.set(r.id, { storeName: r.name, keys: [], createdAt: r.createdAt, updatedAt: r.updatedAt, storageBytes: 0 });
      }
      const entry = map.get(r.id)!;
      entry.keys.push(r.key);
      entry.storageBytes += (r.value?.length ?? 0);
      if (r.createdAt < entry.createdAt) entry.createdAt = r.createdAt;
      if (r.updatedAt > entry.updatedAt) entry.updatedAt = r.updatedAt;
    }
    return Array.from(map.entries()).map(([storeId, v]) => ({
      storeId, storeName: v.storeName, keys: v.keys,
      storageBytes: v.storageBytes, createdAt: v.createdAt, updatedAt: v.updatedAt,
    }));
  }

  async getKvStoreGroupedCount(): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .select({ count: count() })
      .from(
        drizzle.select({ id: apifyKvStoreTable.id })
          .from(apifyKvStoreTable)
          .groupBy(apifyKvStoreTable.id).as('sub'),
      )
      .execute();
    return result[0]?.count ?? 0;
  }

  async getKvStoreCount(actorId?: string): Promise<number> {
    const drizzle = await this.db.getDb();
    let query = drizzle
      .select({ count: count() })
      .from(apifyKvStoreTable).$dynamic();
    if (actorId) query = query.where(eq(apifyKvStoreTable.actor_id, actorId));
    const result = await query.execute();
    return result[0]?.count ?? 0;
  }

  async setKvEntry(data: { storeId: string; storeName: string; actorId?: string; key: string; value: string; contentType?: string }): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const ts = now();
    await drizzle.insert(apifyKvStoreTable).values({
      id: data.storeId, name: data.storeName, actor_id: data.actorId ?? '',
      key: data.key, value: data.value, content_type: data.contentType ?? 'json',
      created_at: ts, updated_at: ts,
    }).onConflictDoUpdate({
      target: [apifyKvStoreTable.id, apifyKvStoreTable.key],
      set: { value: data.value, content_type: data.contentType ?? 'json', updated_at: ts },
    }).execute();
    return true;
  }

  async getKvEntry(storeId: string, key: string): Promise<KvEntryResult | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyKvStoreTable)
      .where(and(eq(apifyKvStoreTable.id, storeId), eq(apifyKvStoreTable.key, key))).execute();
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      storeId: r.id, storeName: r.name ?? '', actorId: r.actor_id ?? '',
      key: r.key, value: r.value ?? '', contentType: r.content_type ?? 'json',
      createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '',
    };
  }

  async getKvStoreEntries(storeId: string): Promise<KvEntryResult[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyKvStoreTable)
      .where(eq(apifyKvStoreTable.id, storeId)).orderBy(desc(apifyKvStoreTable.updated_at)).execute();
    return rows.map((r) => ({
      storeId: r.id, storeName: r.name ?? '', actorId: r.actor_id ?? '',
      key: r.key, value: r.value ?? '', contentType: r.content_type ?? 'json',
      createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '',
    }));
  }

  async deleteKvEntry(storeId: string, key: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyKvStoreTable)
      .where(and(eq(apifyKvStoreTable.id, storeId), eq(apifyKvStoreTable.key, key))).execute();
    return true;
  }

  async deleteKvStore(storeId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyKvStoreTable).where(eq(apifyKvStoreTable.id, storeId)).execute();
    return true;
  }
}
