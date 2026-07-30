/**
 * 通知偏好服务
 *
 * 职责：用户通知偏好读写
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly db: DatabaseService) {}

  private notifKey(userId: string) {
    return `apify_notif:${userId}`;
  }

  /** 获取通知偏好 */
  async getNotificationPreferences(userId: string): Promise<Record<string, boolean>> {
    const client = await this.db.getRawClient();
    const row = await client.execute({
      sql: 'SELECT value FROM kv WHERE key = ?',
      args: [this.notifKey(userId)],
    });
    const defaults: Record<string, boolean> = {
      email: true,
      daily: true,
      runAlert: true,
      billing: true,
      product: false,
    };
    if (!row.rows[0]?.value) return defaults;
    try {
      return { ...defaults, ...JSON.parse(row.rows[0].value as string) };
    } catch {
      return defaults;
    }
  }

  /** 更新通知偏好 */
  async updateNotificationPreferences(
    userId: string,
    prefs: Record<string, boolean>,
  ): Promise<Record<string, boolean>> {
    const client = await this.db.getRawClient();
    const current = await this.getNotificationPreferences(userId);
    const merged = { ...current, ...prefs };
    await client.execute({
      sql: 'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
      args: [this.notifKey(userId), JSON.stringify(merged)],
    });
    return merged;
  }
}
