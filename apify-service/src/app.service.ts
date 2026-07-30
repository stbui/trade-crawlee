/**
 * 系统服务
 *
 * 职责：应用索引、系统状态等轻量级功能
 */
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  /** GET /api — API 索引 */
  getIndex() {
    return { name: 'Apify Platform API', version: '1.0.0', endpoints: {} };
  }

  /** 获取全局统计概览 */
  async getStats(userId: string): Promise<any> {
    return { total: 0, running: 0 };
  }

  /** 获取聚合通知消息 */
  async getMessages(userId: string): Promise<any[]> {
    return [];
  }

  /** 测试 HTTP 请求 */
  async testHttpRequest(body: any): Promise<any> {
    return { status: 200, body: {} };
  }
}
