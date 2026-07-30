/**
 * Issue 服务
 *
 * 职责：Actor Issue CRUD
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc } from 'drizzle-orm';
import { apifyIssueTable } from '../database/schema';
import { uid, now } from '../common/utils';

export interface IssueResult {
  id: string; actorId: string; title: string; status: string;
  severity: string; reporter: string; description: string;
  createdAt: string; updatedAt: string;
}

@Injectable()
export class IssueService {
  private readonly logger = new Logger(IssueService.name);

  constructor(private readonly db: DatabaseService) {}

  async getIssueList(actorId: string, status: string): Promise<IssueResult[]> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyIssueTable.actor_id, actorId)];
    if (status && status !== 'all') conditions.push(eq(apifyIssueTable.status, status));
    const rows = await drizzle.select().from(apifyIssueTable).where(and(...conditions)).orderBy(desc(apifyIssueTable.created_at)).execute();
    return rows.map((r) => ({ id: r.id, actorId: r.actor_id, title: r.title ?? '', status: r.status ?? 'open', severity: r.severity ?? 'medium', reporter: r.reporter ?? 'system', description: r.description ?? '', createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '' }));
  }

  async createIssue(data: { actorId: string; title: string; severity?: string; description?: string; reporter?: string }): Promise<IssueResult> {
    const drizzle = await this.db.getDb();
    const id = uid(); const ts = now();
    await drizzle.insert(apifyIssueTable).values({ id, actor_id: data.actorId, title: data.title, severity: data.severity ?? 'medium', reporter: data.reporter ?? 'system', description: data.description ?? '', status: 'open', created_at: ts, updated_at: ts }).execute();
    return { id, actorId: data.actorId, title: data.title, status: 'open', severity: data.severity ?? 'medium', reporter: data.reporter ?? 'system', description: data.description ?? '', createdAt: ts, updatedAt: ts };
  }

  async updateIssueStatus(id: string, status: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.update(apifyIssueTable).set({ status, updated_at: now() }).where(eq(apifyIssueTable.id, id)).execute();
    return true;
  }

  async deleteIssue(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyIssueTable).where(eq(apifyIssueTable.id, id)).execute();
    return true;
  }
}
