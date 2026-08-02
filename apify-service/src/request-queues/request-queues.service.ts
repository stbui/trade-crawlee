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

  /**
   * 批量入队（Crawlee batchAddRequests 适配用）
   * 单条 INSERT ... ON CONFLICT(queue_id, unique_key) DO NOTHING RETURNING 一次判定全部重复项，
   * 队列计数只回写一次。分批 64 行/语句（SQLite 默认变量上限 999，13 列 × 64 ≈ 832 留余量）。
   * @returns added — 成功插入项；duplicated — 已存在（含批内重复）未插入项
   */
  async batchAdd(
    queueId: string,
    requests: { url: string; uniqueKey?: string; method?: string; headers?: any; payload?: string; priority?: number; maxRetries?: number }[],
  ): Promise<{ added: { id: string; uniqueKey: string }[]; duplicated: { uniqueKey: string; url: string }[] }> {
    const drizzle = await this.db.getDb();
    if (!requests || requests.length === 0) return { added: [], duplicated: [] };
    const ts = now();

    // 批内按 uniqueKey 去重（重复的只留第一条，其余计入 duplicated）
    const rows: typeof apifyRequestQueueItemTable.$inferInsert[] = [];
    const seen = new Set<string>();
    for (const r of requests) {
      const uniqueKey = r.uniqueKey || r.url;
      if (seen.has(uniqueKey)) continue;
      seen.add(uniqueKey);
      rows.push({
        id: uid(), queue_id: queueId, url: r.url, unique_key: uniqueKey,
        method: r.method ?? 'GET', headers: JSON.stringify(r.headers ?? {}),
        payload: r.payload ?? '', priority: r.priority ?? 0,
        status: 'pending', retry_count: 0, max_retries: r.maxRetries ?? 3,
        error: '', handled_at: '', created_at: ts, updated_at: ts,
      });
    }

    const added: { id: string; uniqueKey: string }[] = [];
    const insertedKeys = new Set<string>();
    const CHUNK = 64;
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        const inserted = await drizzle.insert(apifyRequestQueueItemTable)
          .values(chunk)
          .onConflictDoNothing({ target: [apifyRequestQueueItemTable.queue_id, apifyRequestQueueItemTable.unique_key] })
          .returning({ id: apifyRequestQueueItemTable.id, uniqueKey: apifyRequestQueueItemTable.unique_key })
          .execute();
        for (const row of inserted) {
          insertedKeys.add(row.uniqueKey);
          added.push(row);
        }
      }
    } catch (err) {
      // ON CONFLICT target 依赖唯一索引（唯一性只在建库迁移中创建）——索引缺失时回退逐条 addRequest
      this.logger.warn(`batchAdd 批量插入失败，回退逐条: ${(err as Error).message}`);
      for (const r of rows) {
        const one = await this.addRequest(queueId, {
          url: r.url as string, uniqueKey: r.unique_key as string,
          method: r.method as string, headers: r.headers, payload: r.payload as string,
          priority: r.priority as number, maxRetries: r.max_retries as number,
        });
        if (one) {
          insertedKeys.add(one.uniqueKey);
          added.push(one);
        }
      }
    }

    if (added.length > 0) {
      await drizzle.update(apifyRequestQueueTable).set({
        total_request_count: sql`total_request_count + ${added.length}`,
        pending_request_count: sql`pending_request_count + ${added.length}`,
        updated_at: ts,
      }).where(eq(apifyRequestQueueTable.id, queueId)).execute();
    }

    // duplicated = 每个"未插入"的传入项（含批内重复项：同一 uniqueKey 传入 2 次只插入 1 次，
    // 第二次未插入 → 计入 duplicated；不能用"uniqueKey 是否已插入"判断，否则批内重复项被误判）
    const insertedCounts = new Map<string, number>();
    for (const key of insertedKeys) insertedCounts.set(key, 1);
    const duplicated: { uniqueKey: string; url: string }[] = [];
    for (const r of requests) {
      const uniqueKey = r.uniqueKey || r.url;
      const remaining = insertedCounts.get(uniqueKey) || 0;
      if (remaining > 0) {
        insertedCounts.set(uniqueKey, remaining - 1); // 该传入项与插入配额相抵（已入队）
      } else {
        duplicated.push({ uniqueKey, url: r.url });
      }
    }
    return { added, duplicated };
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

  /**
   * 获取下一个待处理请求并原子性地标记为 processing
   * 单条 UPDATE ... ORDER BY ... LIMIT 1 RETURNING：认领与状态切换在同一条语句内完成，
   * 修复原先「先 SELECT 后 UPDATE」两步在并发下重复认领同一请求的问题
   */
  async fetchNext(queueId: string): Promise<Record<string, unknown> | null> {
    const rows = await this.listAndLockHead(queueId, 1);
    if (!rows[0]) return null;
    const item = rows[0];
    return {
      id: item.id, url: item.url, uniqueKey: item.uniqueKey,
      method: item.method, headers: item.headers, payload: item.payload,
      retryCount: item.retryCount, maxRetries: item.maxRetries,
    };
  }

  /**
   * 批量取锁：原子认领队列头部 N 个 pending 请求并标记 processing（Crawlee listAndLockHead 语义）
   * 单条 UPDATE ... WHERE id IN (SELECT ... LIMIT ?) RETURNING —— 认领与状态切换在同一条语句内完成，
   * 并发调用者认领到的请求集合互不重叠。
   * （注：不用 drizzle update builder —— 其 RETURNING 会生成在 ORDER BY 之前，SQLite 语法错误；
   *  取锁排序放在子查询中，RETURNING 自然位于语句末尾）
   */
  async listAndLockHead(queueId: string, limit = 1): Promise<Record<string, unknown>[]> {
    const client = await this.db.getRawClient();
    const result = await client.execute({
      sql: `UPDATE apify_request_queue_item
            SET status = 'processing', updated_at = ?
            WHERE id IN (
              SELECT id FROM apify_request_queue_item
              WHERE queue_id = ? AND status = 'pending'
              ORDER BY priority ASC, created_at ASC
              LIMIT ?
            )
            RETURNING id, url, unique_key, method, headers, payload, retry_count, max_retries`,
      args: [now(), queueId, Math.max(1, limit)],
    });
    return (result.rows || []).map((r: any) => ({
      id: r.id, url: r.url, uniqueKey: r.unique_key,
      method: (r.method ?? 'GET').toUpperCase(), headers: r.headers, payload: r.payload,
      retryCount: r.retry_count ?? 0, maxRetries: r.max_retries ?? 3,
    }));
  }

  /** 标记请求为已处理（幂等：原状态已 handled 或 item 不存在时不再累加计数） */
  async markHandled(queueId: string, itemId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select({ status: apifyRequestQueueItemTable.status })
      .from(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.id, itemId), eq(apifyRequestQueueItemTable.queue_id, queueId)))
      .limit(1).execute();
    const item = rows[0];
    if (!item) return false; // item 不存在 → 不更新不计

    const alreadyHandled = item.status === 'handled';
    await drizzle.update(apifyRequestQueueItemTable)
      .set({ status: 'handled', handled_at: now(), updated_at: now() })
      .where(eq(apifyRequestQueueItemTable.id, itemId))
      .execute();

    if (!alreadyHandled) {
      await drizzle.update(apifyRequestQueueTable)
        .set({ handled_request_count: sql`handled_request_count + 1`, updated_at: now() })
        .where(eq(apifyRequestQueueTable.id, queueId))
        .execute();
    }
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
      // reclaim 语义：回 pending 时 retryCount 必须递增（官方 API 行为）。
      // crawlee 传的 retryCount 是本地缓存值（可能未变），取 max(body 值, 当前+1) 兼容两种情况：
      //   - crawlee 已自行 +1（body = 当前+1）→ 用 body 值
      //   - 直接 reclaim（body = 当前值）→ 强制 +1
      if (item.status !== 'pending') updates.status = 'pending';
      updates.retry_count = data.retryCount !== undefined
        ? Math.max(data.retryCount as number, (item.retry_count ?? 0) + 1)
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

  /** 删除单个请求条目（官方 DELETE /v2/request-queues/{id}/requests/{requestId}） */
  async deleteRequest(queueId: string, itemId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select({ status: apifyRequestQueueItemTable.status })
      .from(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.id, itemId), eq(apifyRequestQueueItemTable.queue_id, queueId)))
      .limit(1).execute();
    const item = rows[0];
    if (!item) return false;

    const ts = now();
    const wasPending = item.status === 'pending';
    const wasHandled = item.status === 'handled';
    await drizzle.delete(apifyRequestQueueItemTable)
      .where(and(eq(apifyRequestQueueItemTable.id, itemId), eq(apifyRequestQueueItemTable.queue_id, queueId)))
      .execute();

    // 同步队列计数（SQLite 无 MAX(a,b) 标量函数，用 CASE 防负）
    const dec = (col: string) => sql`CASE WHEN ${sql.raw(col)} > 0 THEN ${sql.raw(col)} - 1 ELSE 0 END`;
    const updates: Record<string, unknown> = { updated_at: ts };
    if (wasPending) updates.pending_request_count = dec('pending_request_count');
    if (wasHandled) updates.handled_request_count = dec('handled_request_count');
    updates.total_request_count = dec('total_request_count');
    await drizzle.update(apifyRequestQueueTable).set(updates)
      .where(eq(apifyRequestQueueTable.id, queueId)).execute();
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
