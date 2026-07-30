/**
 * 任务领域服务
 *
 * 职责：任务 CRUD
 */

import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count, sql } from 'drizzle-orm';

import { apifyTaskTable, apifyActorTable } from '../database/schema';
import { uid, now, safeJson } from '../common/utils';

export interface TaskResult {
  id: string;
  actorId: string;
  name: string;
  description: string;
  input: any;
  scheduleId: string;
  isPublic: boolean;
  createdBy: string;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  actorName?: string;
  actorIcon?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserFilter {
  userId: string;
  role: string;
}

@Injectable()
export class TaskService {
  private readonly logger = new Logger(TaskService.name);

  constructor(private readonly db: DatabaseService) {}

  async getTaskList(filter?: {
    actorId?: string;
    search?: string;
    offset?: number;
    limit?: number;
    userFilter?: UserFilter;
  }): Promise<TaskResult[]> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (filter?.userFilter && filter.userFilter.role !== 'admin') {
      conditions.push(eq(apifyTaskTable.created_by, filter.userFilter.userId));
    }
    if (filter?.actorId)
      conditions.push(eq(apifyTaskTable.actor_id, filter.actorId));

    const rows = await drizzle
      .select({
        task: apifyTaskTable,
        actorName: apifyActorTable.name,
        actorIcon: apifyActorTable.icon,
      })
      .from(apifyTaskTable)
      .leftJoin(
        apifyActorTable,
        eq(apifyTaskTable.actor_id, apifyActorTable.id),
      )
      .where(and(...conditions))
      .orderBy(desc(apifyTaskTable.updated_at))
      .limit(filter?.limit ?? 50)
      .offset(filter?.offset ?? 0)
      .execute();

    let result = rows.map((r) =>
      this.mapTask(r.task, {
        name: r.actorName ?? undefined,
        icon: r.actorIcon ?? undefined,
      }),
    );
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      result = result.filter((t) => t.name.toLowerCase().includes(q));
    }
    return result;
  }

  async getTaskCount(userFilter?: UserFilter): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (userFilter && userFilter.role !== 'admin') {
      conditions.push(eq(apifyTaskTable.created_by, userFilter.userId));
    }
    let query = drizzle
      .select({ count: count() })
      .from(apifyTaskTable)
      .$dynamic();
    if (conditions.length > 0) query = query.where(and(...conditions));
    const result = await query.execute();
    return result[0]?.count ?? 0;
  }

  async createTask(data: any): Promise<TaskResult> {
    const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    await drizzle
      .insert(apifyTaskTable)
      .values({
        id,
        actor_id: data.actorId,
        name: data.name,
        description: data.description ?? '',
        input: JSON.stringify(data.input ?? {}),
        schedule_id: data.scheduleId ?? '',
        is_public: data.isPublic ? 1 : 0,
        created_by: data.createdBy ?? '',
        total_runs: 0,
        last_run_at: '',
        last_run_status: '',
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return (await this.getTaskById(id))!;
  }

  async getTaskById(
    id: string,
    userFilter?: UserFilter,
  ): Promise<TaskResult | null> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyTaskTable.id, id)];
    if (userFilter && userFilter.role !== 'admin') {
      conditions.push(eq(apifyTaskTable.created_by, userFilter.userId));
    }
    const rows = await drizzle
      .select({
        task: apifyTaskTable,
        actorName: apifyActorTable.name,
        actorIcon: apifyActorTable.icon,
      })
      .from(apifyTaskTable)
      .leftJoin(
        apifyActorTable,
        eq(apifyTaskTable.actor_id, apifyActorTable.id),
      )
      .where(and(...conditions))
      .execute();
    return rows[0]
      ? this.mapTask(rows[0].task, {
          name: rows[0].actorName ?? undefined,
          icon: rows[0].actorIcon ?? undefined,
        })
      : null;
  }

  async updateTask(
    id: string,
    data: any,
    userFilter?: UserFilter,
  ): Promise<TaskResult | null> {
    const drizzle = await this.db.getDb();
    if (userFilter) {
      const current = await this.getTaskById(id, userFilter);
      if (!current) return null;
    }
    const values: Record<string, unknown> = { updated_at: now() };
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;
    if (data.input !== undefined) values.input = JSON.stringify(data.input);
    if (data.scheduleId !== undefined) values.schedule_id = data.scheduleId;
    if (data.isPublic !== undefined) values.is_public = data.isPublic ? 1 : 0;
    if (data.totalRuns !== undefined) values.total_runs = data.totalRuns;
    if (data.lastRunAt !== undefined) values.last_run_at = data.lastRunAt;
    if (data.lastRunStatus !== undefined)
      values.last_run_status = data.lastRunStatus;
    await drizzle
      .update(apifyTaskTable)
      .set(values)
      .where(eq(apifyTaskTable.id, id))
      .execute();
    return this.getTaskById(id);
  }

  async deleteTask(id: string, userFilter?: UserFilter): Promise<boolean> {
    const drizzle = await this.db.getDb();
    if (userFilter) {
      const current = await this.getTaskById(id, userFilter);
      if (!current) return false;
    }
    await drizzle
      .delete(apifyTaskTable)
      .where(eq(apifyTaskTable.id, id))
      .execute();
    return true;
  }

  async incrementTaskRunCount(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .update(apifyTaskTable)
      .set({
        total_runs: sql`total_runs + 1`,
        last_run_at: now(),
        updated_at: now(),
      })
      .where(eq(apifyTaskTable.id, id))
      .execute();
    return true;
  }

  private mapTask(
    r: typeof apifyTaskTable.$inferSelect,
    actorInfo?: { name?: string; icon?: string },
  ): TaskResult {
    return {
      id: r.id,
      actorId: r.actor_id,
      name: r.name ?? '',
      description: r.description ?? '',
      input: safeJson(r.input, {}),
      scheduleId: r.schedule_id ?? '',
      isPublic: r.is_public === 1,
      createdBy: r.created_by ?? '',
      totalRuns: r.total_runs ?? 0,
      lastRunAt: r.last_run_at ?? '',
      lastRunStatus: r.last_run_status ?? '',
      actorName: actorInfo?.name,
      actorIcon: actorInfo?.icon,
      createdAt: r.created_at ?? '',
      updatedAt: r.updated_at ?? '',
    };
  }
}
