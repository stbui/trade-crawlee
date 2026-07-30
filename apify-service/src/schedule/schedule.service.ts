/**
 * 调度领域服务
 *
 * 职责：调度 CRUD
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, desc, count } from 'drizzle-orm';

import { apifyScheduleTable } from '../database/schema';
import { uid, now, safeJson } from '../common/utils';

@Injectable()
export class ScheduleService {
  private readonly logger = new Logger(ScheduleService.name);

  constructor(private readonly db: DatabaseService) {}

  async getScheduleList(filter?: {
    offset?: number;
    limit?: number;
  }): Promise<any[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyScheduleTable)
      .orderBy(desc(apifyScheduleTable.created_at))
      .limit(filter?.limit ?? 50)
      .offset(filter?.offset ?? 0)
      .execute();
    return rows.map((r) => this.mapSchedule(r));
  }

  async getScheduleCount(): Promise<number> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ count: count() })
      .from(apifyScheduleTable)
      .execute();
    return rows[0]?.count ?? 0;
  }

  async createSchedule(data: any): Promise<any> {
    const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    await drizzle
      .insert(apifyScheduleTable)
      .values({
        id,
        name: data.name ?? '',
        description: data.description ?? '',
        cron_expression: data.cronExpression ?? '',
        timezone: data.timezone ?? 'UTC',
        is_enabled: data.isEnabled !== false ? 1 : 0,
        is_exclusive: data.isExclusive ? 1 : 0,
        actions: JSON.stringify(data.actions ?? (data.actorId ? [{
          type: 'run_actor',
          actorId: data.actorId,
          input: data.input ?? {},
        }] : [])),
        last_run_at: data.lastRunAt ?? '',
        next_run_at: data.nextRunAt ?? '',
        created_by: data.createdBy ?? '',
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return this.getScheduleById(id);
  }

  async getScheduleById(id: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyScheduleTable)
      .where(eq(apifyScheduleTable.id, id))
      .execute();
    return rows[0] ? this.mapSchedule(rows[0]) : null;
  }

  async updateSchedule(id: string, data: any): Promise<any> {
    const existing = await this.getScheduleById(id);
    if (!existing) return null;
    const drizzle = await this.db.getDb();
    const values: Record<string, unknown> = { updated_at: now() };
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;
    if (data.cronExpression !== undefined)
      values.cron_expression = data.cronExpression;
    if (data.timezone !== undefined) values.timezone = data.timezone;
    if (data.isEnabled !== undefined)
      values.is_enabled = data.isEnabled ? 1 : 0;
    if (data.isExclusive !== undefined)
      values.is_exclusive = data.isExclusive ? 1 : 0;
    if (data.actions !== undefined)
      values.actions = JSON.stringify(data.actions);
    if (data.actorId !== undefined || data.input !== undefined) {
      const currentActions = safeJson<any>(
        existing.actions ?? '[]',
        [],
      );
      const nonRunActions = (Array.isArray(currentActions) ? currentActions : []).filter(
        (a: any) => a?.type !== 'run_actor',
      );
      nonRunActions.push({
        type: 'run_actor',
        actorId: data.actorId ?? existing.actorId ?? '',
        input: data.input ?? existing.input ?? {},
      });
      values.actions = JSON.stringify(nonRunActions);
    }
    if (data.lastRunAt !== undefined) values.last_run_at = data.lastRunAt;
    if (data.nextRunAt !== undefined) values.next_run_at = data.nextRunAt;
    await drizzle
      .update(apifyScheduleTable)
      .set(values)
      .where(eq(apifyScheduleTable.id, id))
      .execute();
    return this.getScheduleById(id);
  }

  async deleteSchedule(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .delete(apifyScheduleTable)
      .where(eq(apifyScheduleTable.id, id))
      .execute();
    return true;
  }

  isSchedulerRunning(): boolean {
    return false;
  }

  private mapSchedule(r: any): any {
    const actions = safeJson<any>(r.actions, []);
    const runAction = Array.isArray(actions) ? actions.find((a: any) => a?.type === 'run_actor') : null;
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      cronExpression: r.cron_expression ?? '',
      timezone: r.timezone ?? 'UTC',
      isEnabled: r.is_enabled === 1,
      isExclusive: r.is_exclusive === 1,
      actorId: runAction?.actorId ?? '',
      input: runAction?.input ?? {},
      actions,
      lastRunAt: r.last_run_at ?? '',
      nextRunAt: r.next_run_at ?? '',
      createdBy: r.created_by ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}
