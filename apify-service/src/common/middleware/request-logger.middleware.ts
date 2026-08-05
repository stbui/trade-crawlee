/**
 * 请求日志中间件
 *
 * 结构化 JSON 日志 + 请求 ID（X-Request-Id，贯穿日志便于排障）。
 * 输出到 stdout，生产由容器日志驱动收集（json-file driver 已配置轮转）。
 */

import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { MetricsService } from '../../metrics/metrics.service';

/** 不记录的健康/静态路径（避免噪音） */
const SKIP_PATHS = ['/health', '/health/ready', '/health/status', '/metrics'];

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly metrics: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const start = Date.now();
    const requestId = (req.headers['x-request-id'] as string) || randomUUID();
    req.headers['x-request-id'] = requestId;
    res.setHeader('X-Request-Id', requestId);

    // 响应结束时记录
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      const path = req.originalUrl || req.url || '';
      if (SKIP_PATHS.some((p) => path.startsWith(p))) return;

      this.metrics.recordRequest(req.method, path.split('?')[0], res.statusCode, durationMs);

      this.logger.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          requestId,
          method: req.method,
          path,
          status: res.statusCode,
          durationMs,
          ip: req.ip || '',
          ua: (req.headers['user-agent'] || '').slice(0, 120),
        }),
      );
    });

    next();
  }
}
