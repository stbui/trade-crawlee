/**
 * 请求队列领域服务
 *
 * 职责：Request Queue CRUD 及条目管理
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, asc, sql, count } from 'drizzle-orm';
import {
  apifyRequestQueueTable, apifyRequestQueueItemTable,
} from '../database/schema';
import { uid, now, safeJson } from '../common/utils';

export interface RequestQueueItemResult {
  id: string; queueId: string; queueName: string; actorId: string;
  url: string; uniqueKey: string; method: string;
  headers: Record<string, unknown>; payload: string;
  status: string; retryCount: number; maxRetries: number;
  priority: number; error: string;
  handledAt: string; createdAt: string; updatedAt: string;
}

@Injectable()
export class RequestQueueService {
  private readonly logger = new Logger(RequestQueueService.name);

  constructor(private readonly db: DatabaseService) {}

  async getStats(opts?: { offset?: number; limit?: number }): Promise<any[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select({
      id: apifyRequestQueueTable.id, name: apifyRequestQueueTable.name,
      total: sql<number>`COUNT(${apifyRequestQueueItemTable.id})`,
      pending: sql<number>`SUM(CASE WHEN ${apifyRequestQueueItemTable.status} = 'pending' THEN 1 ELSE 0 END)`,
      handled: sql<number>`SUM(CASE WHEN ${apifyRequestQueueItemTable.status} = 'handled' THEN 1 ELSE 0 END)`,
      failed: sql<number>`SUM(CASE WHEN ${apifyRequestQueueItemTable.status} = 'failed' THEN 1 ELSE 0 END)`,
      storageBytes: sql<number>`SUM(LENGTH(COALESCE(${apifyRequestQueueItemTable.url},'') || COALESCE(${apifyRequestQueueItemTable.payload},'')))`,
      createdAt: apifyRequestQueueTable.created_at,
      updatedAt: apifyRequestQueueTable.updated_at,
    }).from(apifyRequestQueueTable)
      .leftJoin(apifyRequestQueueItemTable, eq(apifyRequestQueueTable.id, apifyRequestQueueItemTable.queue_id))
      .groupBy(apifyRequestQueueTable.id).$dynamic();
    query = query.orderBy(desc(apifyRequestQueueTable.updated_at));
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => ({
      id: r.id, name: r.name ?? '',
      total: Number(r.total), pending: Number(r.pending), handled: Number(r.handled), failed: Number(r.failed),
      storageBytes: Number(r.storageBytes), createdAt: r.createdAt ?? '', updatedAt: r.updatedAt ?? '',
    }));
  }

  async getQueueCount(): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .select({ count: count() })
      .from(apifyRequestQueueTable)
      .execute();
    return result[0]?.count ?? 0;
  }

  async getItems(id: string, opts?: { status?: string; offset?: number; limit?: number }): Promise<RequestQueueItemResult[]> {
    const drizzle = await this.db.getDb();
    const queue = await drizzle.select().from(apifyRequestQueueTable)
      .where(eq(apifyRequestQueueTable.id, id)).limit(1).execute();
    const queueName = queue[0]?.name ?? '';
    let query = drizzle.select().from(apifyRequestQueueItemTable)
      .where(eq(apifyRequestQueueItemTable.queue_id, id)).$dynamic();
    if (opts?.status) query = query.where(eq(apifyRequestQueueItemTable.status, opts.status));
    query = query.orderBy(desc(apifyRequestQueueItemTable.priority), asc(apifyRequestQueueItemTable.created_at));
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => ({
      id: r.id, queueId: id, queueName, actorId: '',
      url: r.url ?? '', uniqueKey: r.unique_key ?? '', method: r.method ?? 'GET',
      headers: safeJson(r.headers, {}), payload: r.payload ?? '',
      status: r.status ?? 'pending', retryCount: r.retry_count ?? 0, maxRetries: r.max_retries ?? 3,
      priority: r.priority ?? 0, error: r.error ?? '', handledAt: r.handled_at ?? '',
      createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '',
    }));
  }

  async getCount(id: string, status: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions = [eq(apifyRequestQueueItemTable.queue_id, id)];
    if (status) conditions.push(eq(apifyRequestQueueItemTable.status, status));
    const result = await drizzle.select({ count: count() })
      .from(apifyRequestQueueItemTable).where(and(...conditions)).execute();
    return result[0]?.count ?? 0;
  }

  async addRequest(queueId: string, data: { url: string; uniqueKey: string; method?: string; headers?: any; payload?: string; priority?: number; maxRetries?: number }): Promise<{ id: string; url: string; uniqueKey: string } | null> {
    const drizzle = await this.db.getDb();
    const ts = now();
    const itemId = uid();
    try {
      const existing = await drizzle.select({ id: apifyRequestQueueItemTable.id })
        .from(apifyRequestQueueItemTable)
        .where(and(eq(apifyRequestQueueItemTable.queue_id, queueId), eq(apifyRequestQueueItemTable.unique_key, data.uniqueKey)))
        .limit(1).execute();
      if (existing[0]) return null;

      await drizzle.insert(apifyRequestQueueItemTable).values({
        id: itemId, queue_id: queueId, url: data.url, unique_key: data.uniqueKey,
        method: data.method ?? 'GET', headers: JSON.stringify(data.headers ?? {}),
        payload: data.payload ?? '', priority: data.priority ?? 0,
        status: 'pending', retry_count: 0, max_retries: data.maxRetries ?? 3,
        error: '', handled_at: '', created_at: ts, updated_at: ts,
      }).execute();

      await drizzle.update(apifyRequestQueueTable).set({
        total_request_count: sql`total_request_count + 1`,
        pending_request_count: sql`pending_request_count + 1`, updated_at: ts,
      }).where(eq(apifyRequestQueueTable.id, queueId)).execute();
      return { id: itemId, url: data.url, uniqueKey: data.uniqueKey };
    } catch { return null; }
  }

  /** 创建或打开请求队列（幂等） */
  async createQueue(data: {
    name: string;
    queueId: string;
    actorId?: string;
    runId?: string;
  }): Promise<{ id: string; name: string }> {
    const { name, queueId } = data;
    const drizzle = await this.db.getDb();
    const existing = await drizzle.select()
      .from(apifyRequestQueueTable)
      .where(eq(apifyRequestQueueTable.id, queueId))
      .limit(1).execute();
    if (!existing[0]) {
      const tsNow = now();
      await drizzle.insert(apifyRequestQueueTable).values({
        id: queueId, name,
        actor_id: data.actorId ?? '',
        run_id: data.runId ?? '',
        total_request_count: 0, handled_request_count: 0, pending_request_count: 0,
        created_at: tsNow, updated_at: tsNow,
      }).execute();
    }
    return { id: queueId, name };
  }

  /** 获取下一个待处理请求并原子性地标记为 processing */
  async fetchNext(queueId: string): Promise<Record<string, unknown> | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select()
      .from(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.queue_id, queueId), eq(apifyRequestQueueItemTable.status, 'pending')))
      .orderBy(asc(apifyRequestQueueItemTable.priority), asc(apifyRequestQueueItemTable.created_at))
      .limit(1).execute();
    if (!rows[0]) return null;
    const item = rows[0];
    await drizzle.update(apifyRequestQueueItemTable)
      .set({ status: 'processing', updated_at: now() })
      .where(eq(apifyRequestQueueItemTable.id, item.id))
      .execute();
    return {
      id: item.id, url: item.url, uniqueKey: item.unique_key,
      method: item.method, headers: item.headers, payload: item.payload,
      retryCount: item.retry_count, maxRetries: item.max_retries,
    };
  }

  /** 标记请求为已处理 */
  async markHandled(queueId: string, itemId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.update(apifyRequestQueueItemTable)
      .set({ status: 'handled', handled_at: now(), updated_at: now() })
      .where(eq(apifyRequestQueueItemTable.id, itemId))
      .execute();
    await drizzle.update(apifyRequestQueueTable)
      .set({ handled_request_count: sql`handled_request_count + 1`, updated_at: now() })
      .where(eq(apifyRequestQueueTable.id, queueId))
      .execute();
    return true;
  }

  /** 回收请求（标记为 pending，用于重试） */
  async reclaimItem(queueId: string, itemId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.update(apifyRequestQueueItemTable)
      .set({ status: 'pending', retry_count: sql`retry_count + 1`, updated_at: now() })
      .where(eq(apifyRequestQueueItemTable.id, itemId))
      .execute();
    return true;
  }

  /** 获取队列头部（第一个 pending 项，不改变状态） */
  async getHead(queueId: string): Promise<Record<string, unknown> | null> {
    const items = await this.getHeadItems(queueId, 1);
    return items[0] ? { id: items[0].id, url: items[0].url } : null;
  }

  /** 获取队列头部 N 个 pending 项（不改变状态，Crawlee listHead 适配用） */
  async getHeadItems(queueId: string, limit = 1): Promise<Record<string, unknown>[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select()
      .from(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.queue_id, queueId), eq(apifyRequestQueueItemTable.status, 'pending')))
      .orderBy(asc(apifyRequestQueueItemTable.priority), asc(apifyRequestQueueItemTable.created_at))
      .limit(Math.max(1, limit)).execute();
    return rows.map((r) => ({
      id: r.id, retryCount: r.retry_count ?? 0,
      uniqueKey: r.unique_key, url: r.url,
      method: (r.method ?? 'GET').toUpperCase(),
    }));
  }

  /** 获取单个请求条目详情（Crawlee getRequest 适配用） */
  async getItem(queueId: string, itemId: string): Promise<Record<string, unknown> | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select()
      .from(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.id, itemId), eq(apifyRequestQueueItemTable.queue_id, queueId)))
      .limit(1).execute();
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id, url: r.url, uniqueKey: r.unique_key,
      method: (r.method ?? 'GET').toUpperCase(),
      headers: safeJson(r.headers, {}),
      payload: r.payload ?? '',
      priority: r.priority ?? 0,
      retryCount: r.retry_count ?? 0,
      maxRetries: r.max_retries ?? 3,
      errorMessages: r.error ? r.error.split('\n').filter(Boolean) : [],
      status: r.status ?? 'pending',
      handledAt: r.handled_at ?? '',
      createdAt: r.created_at ?? '',
      updatedAt: r.updated_at ?? '',
    };
  }

  /**
   * 更新请求条目（Crawlee updateRequest 适配用）
   *
   * - body.handledAt 存在 → 标记 handled（幂等计数，等同 mark-handled）
   * - 否则 → 回 pending 并更新字段（等同 reclaim + 字段更新；retryCount 未给时 +1）
   */
  async updateItem(
    queueId: string,
    itemId: string,
    data: Record<string, unknown>,
  ): Promise<{ requestId: string; wasAlreadyPresent: boolean; wasAlreadyHandled: boolean } | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select()
      .from(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.id, itemId), eq(apifyRequestQueueItemTable.queue_id, queueId)))
      .limit(1).execute();
    const item = rows[0];
    if (!item) return null;

    const ts = now();
    const updates: Record<string, unknown> = { updated_at: ts };
    if (data.url !== undefined) updates.url = data.url as string;
    if (data.uniqueKey !== undefined) updates.unique_key = data.uniqueKey as string;
    if (data.method !== undefined) updates.method = data.method as string;
    if (data.headers !== undefined) updates.headers = JSON.stringify(data.headers);
    if (data.payload !== undefined) updates.payload = data.payload as string;
    if (data.priority !== undefined) updates.priority = data.priority as number;
    if (data.maxRetries !== undefined) updates.max_retries = data.maxRetries as number;
    if (data.errorMessages !== undefined) {
      updates.error = Array.isArray(data.errorMessages)
        ? (data.errorMessages as string[]).join('\n')
        : String(data.errorMessages ?? '');
    }

    const wasAlreadyHandled = item.status === 'handled';
    if (data.handledAt !== undefined) {
      updates.status = 'handled';
      updates.handled_at = (data.handledAt as string) || ts;
      if (!wasAlreadyHandled) {
        await drizzle.update(apifyRequestQueueTable)
          .set({ handled_request_count: sql`handled_request_count + 1`, updated_at: ts })
          .where(eq(apifyRequestQueueTable.id, queueId))
          .execute();
      }
    } else {
      if (item.status !== 'pending') updates.status = 'pending';
      updates.retry_count = data.retryCount !== undefined
        ? (data.retryCount as number)
        : (item.retry_count ?? 0) + 1;
    }

    await drizzle.update(apifyRequestQueueItemTable)
      .set(updates)
      .where(eq(apifyRequestQueueItemTable.id, itemId))
      .execute();
    return { requestId: itemId, wasAlreadyPresent: false, wasAlreadyHandled };
  }

  /** 获取队列统计信息 */
  async getQueueInfo(queueId: string): Promise<{ id: string; name: string; total: number; handled: number; pending: number } | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select()
      .from(apifyRequestQueueTable)
      .where(eq(apifyRequestQueueTable.id, queueId))
      .limit(1).execute();
    if (!rows[0]) return null;
    return {
      id: rows[0].id, name: rows[0].name ?? '',
      total: rows[0].total_request_count ?? 0,
      handled: rows[0].handled_request_count ?? 0,
      pending: rows[0].pending_request_count ?? 0,
    };
  }

  async deleteQueue(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyRequestQueueItemTable).where(eq(apifyRequestQueueItemTable.queue_id, id)).execute();
    await drizzle.delete(apifyRequestQueueTable).where(eq(apifyRequestQueueTable.id, id)).execute();
    this.logger.log(`请求队列 ${id} 已删除`);
    return true;
  }

  async batchDelete(ids: string[]): Promise<number> {
    const drizzle = await this.db.getDb();
    for (const id of ids) {
      await drizzle.delete(apifyRequestQueueItemTable).where(eq(apifyRequestQueueItemTable.queue_id, id)).execute();
    }
    for (const id of ids) {
      await drizzle.delete(apifyRequestQueueTable).where(eq(apifyRequestQueueTable.id, id)).execute();
    }
    this.logger.log(`已批量删除 ${ids.length} 个请求队列`);
    return ids.length;
  }
}
