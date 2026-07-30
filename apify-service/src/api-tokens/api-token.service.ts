/**
 * API Token 服务
 *
 * 职责：API Token 管理（列表、创建、删除）
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count } from 'drizzle-orm';
import { apifyApiTokenTable } from '../database/schema';
import { uid, now } from '../common/utils';

@Injectable()
export class ApiTokenService {
  private readonly logger = new Logger(ApiTokenService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 获取用户 Token 列表 */
  async getTokenList(userId: string): Promise<any[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select()
      .from(apifyApiTokenTable)
      .where(eq(apifyApiTokenTable.user_id, userId))
      .orderBy(desc(apifyApiTokenTable.created_at))
      .execute();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      token: r.token,
      userId: r.user_id,
      scopes: r.scopes,
      status: r.status,
      lastUsedAt: r.last_used_at ?? '',
      expiresAt: r.expires_at ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  /** 获取 Token 数量 */
  async getTokenCount(userId: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .select({ count: count() })
      .from(apifyApiTokenTable)
      .where(eq(apifyApiTokenTable.user_id, userId))
      .execute();
    return result[0]?.count ?? 0;
  }

  /** 创建 Token */
  async createApiToken(data: {
    name: string;
    userId: string;
    scopes?: string;
    expiresAt?: string;
  }): Promise<any> {
    const drizzle = await this.db.getDb();
    const id = uid();
    const ts = now();
    const rawToken =
      'apify_api_' +
      Array.from({ length: 32 }, () =>
        'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)],
      ).join('');

    await drizzle
      .insert(apifyApiTokenTable)
      .values({
        id,
        name: data.name,
        token: rawToken,
        user_id: data.userId,
        scopes: data.scopes || '*',
        status: 'NORMAL',
        last_used_at: '',
        expires_at: data.expiresAt || '',
        created_at: ts,
        updated_at: ts,
      })
      .execute();
    return { id, token: rawToken, name: data.name };
  }

  /** 删除 Token */
  async deleteApiToken(id: string, userId: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle
      .delete(apifyApiTokenTable)
      .where(and(eq(apifyApiTokenTable.id, id), eq(apifyApiTokenTable.user_id, userId)))
      .execute();
    return true;
  }
}
