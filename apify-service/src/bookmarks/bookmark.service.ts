/**
 * 书签服务
 *
 * 职责：书签 CRUD
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count } from 'drizzle-orm';
import { apifyActorTable, apifyBookmarkTable } from '../database/schema';
import { uid, now } from '../common/utils';

@Injectable()
export class BookmarkService {
  private readonly logger = new Logger(BookmarkService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 获取用户书签列表 */
  async getBookmarks(userId: string): Promise<any[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({ bookmark: apifyBookmarkTable, actor: apifyActorTable })
      .from(apifyBookmarkTable)
      .leftJoin(apifyActorTable, eq(apifyBookmarkTable.actor_id, apifyActorTable.id))
      .where(eq(apifyBookmarkTable.user_id, userId))
      .orderBy(desc(apifyBookmarkTable.created_at))
      .execute();
    return rows.map((r) => ({
      id: r.bookmark.id,
      actorId: r.bookmark.actor_id,
      actor: r.actor
        ? { id: r.actor.id, name: r.actor.name, icon: r.actor.icon, description: r.actor.description, category: r.actor.category }
        : null,
      createdAt: r.bookmark.created_at,
    }));
  }

  /** 获取书签数量 */
  async getBookmarkCount(userId: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .select({ count: count() })
      .from(apifyBookmarkTable)
      .where(eq(apifyBookmarkTable.user_id, userId))
      .execute();
    return result[0]?.count ?? 0;
  }

  /** 添加书签 */
  async addBookmark(userId: string, actorId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .insert(apifyBookmarkTable)
      .values({ id: uid(), user_id: userId, actor_id: actorId, created_at: now() })
      .execute();
    return true;
  }

  /** 删除书签 */
  async removeBookmark(userId: string, actorId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .delete(apifyBookmarkTable)
      .where(and(eq(apifyBookmarkTable.user_id, userId), eq(apifyBookmarkTable.actor_id, actorId)))
      .execute();
    return true;
  }
}
