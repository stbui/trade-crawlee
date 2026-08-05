/**
 * 审计日志服务
 *
 * 记录配置变更留痕（actor/schedule 创建、更新、删除等），
 * 供合规审计和故障排查。fire-and-forget 写入，不阻塞业务。
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { auditLogTable } from '../database/schema';
import { desc, eq, and, count } from 'drizzle-orm';
import { now } from '../common/utils';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 记录一条审计日志（异步，失败仅告警） */
  async record(params: {
    actor?: string;
    action: string;
    entityType?: string;
    entityId?: string;
    detail?: Record<string, unknown>;
    ip?: string;
  }): Promise<void> {
    try {
      const drizzle = await this.db.getDb();
      await drizzle
        .insert(auditLogTable)
        .values({
          actor: params.actor || '',
          action: params.action,
          entity_type: params.entityType || '',
          entity_id: params.entityId || '',
          detail: JSON.stringify(params.detail || {}),
          ip: params.ip || '',
          created_at: now(),
        })
        .execute();
    } catch (err: any) {
      this.logger.warn(`审计日志写入失败: ${err?.message ?? err}`);
    }
  }

  /** 查询审计日志（分页 + 过滤） */
  async list(params: {
    entityType?: string;
    entityId?: string;
    action?: string;
    offset?: number;
    limit?: number;
  }): Promise<{ items: any[]; total: number }> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (params.entityType) conditions.push(eq(auditLogTable.entity_type, params.entityType));
    if (params.entityId) conditions.push(eq(auditLogTable.entity_id, params.entityId));
    if (params.action) conditions.push(eq(auditLogTable.action, params.action));

    const where = conditions.length ? and(...conditions) : undefined;
    const [rows, totalRows] = await Promise.all([
      drizzle
        .select()
        .from(auditLogTable)
        .where(where)
        .orderBy(desc(auditLogTable.id))
        .limit(params.limit ?? 50)
        .offset(params.offset ?? 0)
        .execute(),
      drizzle.select({ c: count() }).from(auditLogTable).where(where).execute(),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        actor: r.actor,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        detail: (() => {
          try { return JSON.parse(r.detail || '{}'); } catch { return {}; }
        })(),
        ip: r.ip,
        createdAt: r.created_at,
      })),
      total: Number(totalRows[0]?.c ?? 0),
    };
  }
}
