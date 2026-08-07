/**
 * Webhook 领域服务
 *
 * 职责：Webhook CRUD + Run 结束事件投递（含重试与统计回写）
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count, sql } from 'drizzle-orm';

import { apifyWebhookTable } from '../database/schema';
import { uid, now, safeJson } from '../common/utils';

type WebhookRow = typeof apifyWebhookTable.$inferSelect;

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(private readonly db: DatabaseService) {}

  // ==================== 投递 ====================

  /** 事件类型与 run 终止状态的匹配 */
  private eventMatches(eventType: string, status: string): boolean {
    switch (eventType) {
      case 'RUN.FINISHED':
        return ['succeeded', 'failed', 'aborted', 'timeout'].includes(status);
      case 'RUN.SUCCEEDED':
        return status === 'succeeded';
      case 'RUN.FAILED':
        return status === 'failed';
      case 'ACTOR.BUILD':
        return false; // 构建事件本期不投递
      default:
        return false;
    }
  }

  /**
   * 快照变更投递（SNAPSHOT.CHANGED 事件）
   *
   * 由采集层在新快照入库（内容 hash 首次出现）时触发；
   * fire-and-forget，投递失败只记日志，不影响采集主流程。
   */
  async deliverSnapshotChanged(params: {
    actorId: string;
    crawlerId?: string;
    snapshotId: string;
    url: string;
    sha256: string;
    version: number;
    statusCode: number;
    fetchedAt: string;
  }): Promise<void> {
    try {
      const drizzle = await this.db.getDb();
      const conditions: any[] = [eq(apifyWebhookTable.is_enabled, 1)];
      // 爬虫实体化后 webhook 挂在 crawler_id 上（actor_id 为空）；双查兼容
      if (params.crawlerId) {
        conditions.push(sql`(${apifyWebhookTable.actor_id} = ${params.crawlerId} OR ${apifyWebhookTable.crawler_id} = ${params.crawlerId})`);
      } else if (params.actorId) {
        conditions.push(eq(apifyWebhookTable.actor_id, params.actorId));
      }
      const rows = await drizzle
        .select()
        .from(apifyWebhookTable)
        .where(and(...conditions))
        .execute();

      for (const row of rows) {
        if (row.event_type !== 'SNAPSHOT.CHANGED') continue;
        const payload = JSON.stringify({
          eventType: 'SNAPSHOT.CHANGED',
          actorId: params.actorId,
          snapshotId: params.snapshotId,
          url: params.url,
          sha256: params.sha256,
          version: params.version,
          statusCode: params.statusCode,
          fetchedAt: params.fetchedAt,
          timestamp: new Date().toISOString(),
        });
        void this.deliverWebhook(row, payload).catch((err: unknown) => {
          this.logger.warn(
            `Webhook 投递失败: id=${row.id}, err=${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }
    } catch (err: unknown) {
      this.logger.warn(`快照变更 Webhook 查询失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Run 结束投递（fire-and-forget，不阻塞 run 收尾）
   *
   * 由 RunService.finishRun 在发布状态事件后调用；投递失败只记日志，
   * 统计回写失败同样不影响调用方。
   */
  async deliverRunFinished(params: {
    runId: string;
    actorId: string;
    crawlerId?: string;
    status: string;
    error?: string;
    finishedAt: string;
  }): Promise<void> {
    try {
      const drizzle = await this.db.getDb();
      const conditions: any[] = [eq(apifyWebhookTable.is_enabled, 1)];
      if (params.crawlerId) {
        conditions.push(sql`(${apifyWebhookTable.actor_id} = ${params.crawlerId} OR ${apifyWebhookTable.crawler_id} = ${params.crawlerId})`);
      } else if (params.actorId) {
        conditions.push(eq(apifyWebhookTable.actor_id, params.actorId));
      }
      const rows = await drizzle
        .select()
        .from(apifyWebhookTable)
        .where(and(...conditions))
        .execute();

      for (const row of rows) {
        if (!this.eventMatches(row.event_type, params.status)) continue;
        const payload = this.buildPayload(row, params);
        void this.deliverWebhook(row, payload).catch((err: unknown) => {
          this.logger.warn(
            `Webhook 投递失败: id=${row.id}, err=${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Webhook 投递查询失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** 构建请求体：request_body 为空 → 默认 JSON payload；非空 → {{变量}} 占位替换 */
  private buildPayload(
    row: WebhookRow,
    params: { runId: string; actorId: string; status: string; error?: string; finishedAt: string },
  ): string {
    const vars: Record<string, string> = {
      runId: params.runId,
      actorId: params.actorId,
      status: params.status,
      error: params.error ?? '',
      finishedAt: params.finishedAt,
    };
    if (row.request_body && row.request_body.trim()) {
      return row.request_body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '');
    }
    return JSON.stringify({
      runId: params.runId,
      actorId: params.actorId,
      status: params.status,
      error: params.error ?? '',
      finishedAt: params.finishedAt,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * 单次投递（含重试与统计回写）
   *
   * 重试策略：网络错误 / 5xx 重试 3 次（退避 1s/2s/4s），4xx 不重试；
   * call_count / last_called_at / last_status 无论成败都回写。
   */
  private async deliverWebhook(row: WebhookRow, body: string): Promise<void> {
    const retryDelays = [1000, 2000, 4000];
    let lastStatus = '';

    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      const res = await this.sendOnce(row, body);
      if (res.ok) {
        lastStatus = String(res.status);
        break;
      }
      lastStatus =
        res.status > 0
          ? `HTTP ${res.status}`
          : `error: ${res.error ?? '网络错误'}`;
      // 4xx 不重试；网络错误（status 0）与 5xx 重试
      if (res.status > 0 && res.status < 500) break;
      if (attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
      }
    }

    await this.recordDelivery(row, lastStatus);
  }

  /** 发送一次 HTTP 请求（10s 超时；GET 时 payload 转 query 参数） */
  private async sendOnce(
    row: WebhookRow,
    body: string,
  ): Promise<{ ok: boolean; status: number; error?: string; responseBody?: string }> {
    try {
      const headers: Record<string, string> = safeJson(row.request_headers, {});
      const method = (row.request_method || 'POST').toUpperCase();
      const init: RequestInit = {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        signal: AbortSignal.timeout(10_000),
      };

      let resp: Response;
      if (method === 'GET') {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(body);
        } catch {
          parsed = {};
        }
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(parsed)) {
          qs.set(k, typeof v === 'string' ? v : JSON.stringify(v));
        }
        const separator = row.request_url.includes('?') ? '&' : '?';
        resp = await fetch(row.request_url + separator + qs.toString(), init);
      } else {
        resp = await fetch(row.request_url, { ...init, body });
      }

      let responseBody = '';
      try {
        responseBody = (await resp.text()).slice(0, 500);
      } catch {
        // 忽略响应体读取失败
      }
      return { ok: resp.ok, status: resp.status, responseBody };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, status: 0, error: msg.slice(0, 200) };
    }
  }

  /** 回写投递统计（无论成败；失败不抛错） */
  private async recordDelivery(row: WebhookRow, status: string): Promise<void> {
    try {
      const drizzle = await this.db.getDb();
      await drizzle
        .update(apifyWebhookTable)
        .set({
          call_count: (row.call_count ?? 0) + 1,
          last_called_at: now(),
          last_status: status,
        })
        .where(eq(apifyWebhookTable.id, row.id))
        .execute();
    } catch (err: unknown) {
      this.logger.warn(
        `Webhook 统计回写失败: id=${row.id}, err=${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * 发送测试事件（单次发送，不重试）
   *
   * 返回状态码与响应体摘要，供前端"测试"按钮展示连通性。
   */
  async sendTest(id: string): Promise<{ statusCode: number; responseBody: string }> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyWebhookTable)
      .where(eq(apifyWebhookTable.id, id))
      .execute();
    const row = rows[0];
    if (!row) return { statusCode: 0, responseBody: 'Webhook 不存在' };

    const body = JSON.stringify({
      test: true,
      runId: 'test',
      actorId: row.actor_id,
      status: 'succeeded',
      finishedAt: now(),
      timestamp: new Date().toISOString(),
    });
    const res = await this.sendOnce(row, body);
    // 记录投递统计，便于用户在列表看到连通性
    await this.recordDelivery(
      row,
      res.ok ? String(res.status) : `error: ${res.error ?? ''}`,
    );
    return { statusCode: res.status, responseBody: res.responseBody ?? res.error ?? '' };
  }

  async getWebhookList(actorId?: string, opts?: { offset?: number; limit?: number }): Promise<any[]> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (actorId) conditions.push(eq(apifyWebhookTable.actor_id, actorId));
    let query = drizzle
      .select()
      .from(apifyWebhookTable)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(apifyWebhookTable.created_at)).$dynamic();
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => this.mapWebhook(r));
  }

  async getWebhookCount(actorId?: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (actorId) conditions.push(eq(apifyWebhookTable.actor_id, actorId));
    const result = await drizzle
      .select({ count: count() })
      .from(apifyWebhookTable)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .execute();
    return result[0]?.count ?? 0;
  }

  async createWebhook(data: any): Promise<any> {
    const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    await drizzle
      .insert(apifyWebhookTable)
      .values({
        id,
        name: data.name ?? '',
        actor_id: data.actorId ?? '',
        event_type: data.eventType ?? 'RUN.FINISHED',
        request_url: data.requestUrl ?? '',
        request_method: data.requestMethod ?? 'POST',
        request_headers: JSON.stringify(data.requestHeaders ?? {}),
        request_body: data.requestBody ?? '',
        is_enabled: data.isEnabled !== false ? 1 : 0,
        call_count: 0,
        last_called_at: '',
        last_status: '',
        created_by: data.createdBy ?? '',
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return this.getWebhookById(id);
  }

  async getWebhookById(id: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyWebhookTable)
      .where(eq(apifyWebhookTable.id, id))
      .execute();
    return rows[0] ? this.mapWebhook(rows[0]) : null;
  }

  async updateWebhook(id: string, data: any): Promise<any> {
    const existing = await this.getWebhookById(id);
    if (!existing) return null;
    const drizzle = await this.db.getDb();
    const values: Record<string, unknown> = { updated_at: now() };
    if (data.name !== undefined) values.name = data.name;
    if (data.actorId !== undefined) values.actor_id = data.actorId;
    if (data.eventType !== undefined) values.event_type = data.eventType;
    if (data.requestUrl !== undefined) values.request_url = data.requestUrl;
    if (data.requestMethod !== undefined)
      values.request_method = data.requestMethod;
    if (data.requestHeaders !== undefined)
      values.request_headers = JSON.stringify(data.requestHeaders);
    if (data.requestBody !== undefined) values.request_body = data.requestBody;
    if (data.isEnabled !== undefined)
      values.is_enabled = data.isEnabled ? 1 : 0;
    await drizzle
      .update(apifyWebhookTable)
      .set(values)
      .where(eq(apifyWebhookTable.id, id))
      .execute();
    return this.getWebhookById(id);
  }

  async deleteWebhook(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .delete(apifyWebhookTable)
      .where(eq(apifyWebhookTable.id, id))
      .execute();
    return true;
  }

  private mapWebhook(r: typeof apifyWebhookTable.$inferSelect): any {
    return {
      id: r.id,
      name: r.name,
      actorId: r.actor_id,
      eventType: r.event_type,
      requestUrl: r.request_url,
      requestMethod: r.request_method,
      requestHeaders: safeJson(r.request_headers, {}),
      requestBody: r.request_body,
      isEnabled: r.is_enabled === 1,
      lastCalledAt: r.last_called_at ?? '',
      callCount: r.call_count ?? 0,
      lastStatus: r.last_status ?? '',
      createdBy: r.created_by ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}
