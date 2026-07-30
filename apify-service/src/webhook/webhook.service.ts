/**
 * Webhook 领域服务
 *
 * 职责：Webhook CRUD
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count } from 'drizzle-orm';

import { apifyWebhookTable } from '../database/schema';
import { uid, now, safeJson } from '../common/utils';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(private readonly db: DatabaseService) {}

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
