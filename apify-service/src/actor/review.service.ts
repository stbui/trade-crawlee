/**
 * Review 服务
 *
 * 职责：Actor 评价 CRUD 与统计
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, sql } from 'drizzle-orm';
import { apifyReviewTable } from '../database/schema';
import { uid, now } from '../common/utils';

export interface ReviewResult {
  id: string; actorId: string; author: string; rating: number;
  text: string; helpfulCount: number; createdAt: string; updatedAt: string;
}

export interface ReviewStatsResult {
  average: number; total: number;
  distribution: { stars: number; count: number }[];
  recommendPct: number;
}

@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(private readonly db: DatabaseService) {}

  async getReviewList(actorId: string, rating?: number): Promise<ReviewResult[]> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [eq(apifyReviewTable.actor_id, actorId)];
    if (rating && rating > 0) conditions.push(eq(apifyReviewTable.rating, rating));
    const rows = await drizzle.select().from(apifyReviewTable).where(and(...conditions)).orderBy(desc(apifyReviewTable.created_at)).execute();
    return rows.map((r) => ({ id: r.id, actorId: r.actor_id, author: r.author ?? '', rating: r.rating ?? 5, text: r.text ?? '', helpfulCount: r.helpful_count ?? 0, createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '' }));
  }

  async getReviewStats(actorId: string): Promise<ReviewStatsResult> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyReviewTable).where(eq(apifyReviewTable.actor_id, actorId)).execute();
    const total = rows.length;
    if (total === 0) return { average: 0, total: 0, distribution: [], recommendPct: 0 };
    const sum = rows.reduce((s, r) => s + r.rating, 0);
    const dist = [5, 4, 3, 2, 1].map((stars) => ({ stars, count: rows.filter((r) => r.rating === stars).length }));
    const recommendCount = dist.filter((d) => d.stars >= 4).reduce((s, d) => s + d.count, 0);
    return { average: Math.round((sum / total) * 10) / 10, total, distribution: dist, recommendPct: Math.round((recommendCount / total) * 100) };
  }

  async createReview(data: { actorId: string; author: string; rating: number; text: string }): Promise<ReviewResult> {
    const drizzle = await this.db.getDb();
    const id = uid(); const ts = now(); const rating = Math.max(1, Math.min(5, data.rating));
    await drizzle.insert(apifyReviewTable).values({ id, actor_id: data.actorId, author: data.author, rating, text: data.text ?? '', helpful_count: 0, created_at: ts, updated_at: ts }).execute();
    return { id, actorId: data.actorId, author: data.author, rating, text: data.text ?? '', helpfulCount: 0, createdAt: ts, updatedAt: ts };
  }

  async markReviewHelpful(id: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.update(apifyReviewTable).set({ helpful_count: sql`helpful_count + 1`, updated_at: now() }).where(eq(apifyReviewTable.id, id)).execute();
    return true;
  }
}
