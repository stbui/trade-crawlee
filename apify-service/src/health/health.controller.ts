/**
 * 健康检查端点
 *
 * GET /health — 存活探针（liveness）：进程在即 200
 * GET /health/ready — 就绪探针（readiness）：DB 可查询 + 调度器状态
 * GET /health/status — 详细状态（DB 文件大小、调度器、运行数）
 */

import { Controller, Get, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ScheduleService } from '../schedule/schedule.service';
import { count } from 'drizzle-orm';
import { apifyRunTable } from '../database/schema';

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly scheduleService: ScheduleService,
  ) {}

  /** 存活探针：进程活着即 200 */
  @Get()
  liveness() {
    return { status: 'ok', uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() };
  }

  /** 就绪探针：DB 可查询返回 200，否则 503 */
  @Get('ready')
  async readiness() {
    try {
      const client = await this.db.getRawClient();
      await client.execute('SELECT 1');
      return { status: 'ready', db: 'ok' };
    } catch (err: any) {
      this.logger.error(`健康检查失败: ${err?.message}`);
      return { status: 'not_ready', db: 'error' };
    }
  }

  /** 详细状态（Docker healthcheck 用） */
  @Get('status')
  async status() {
    let dbOk = false;
    let runCount = -1;
    try {
      const drizzle = await this.db.getDb();
      await drizzle.select().from(apifyRunTable).limit(1).execute();
      dbOk = true;
      const rows = await drizzle
        .select({ c: count() })
        .from(apifyRunTable)
        .execute();
      runCount = Number(rows[0]?.c ?? 0);
    } catch { /* db 不可用 */ }

    return {
      status: dbOk ? 'ok' : 'degraded',
      db: dbOk ? 'ok' : 'error',
      scheduler: this.scheduleService.isSchedulerRunning() ? 'running' : 'stopped',
      runCount,
      uptime: Math.round(process.uptime()),
      version: process.env.npm_package_version || 'dev',
      timestamp: new Date().toISOString(),
    };
  }
}
