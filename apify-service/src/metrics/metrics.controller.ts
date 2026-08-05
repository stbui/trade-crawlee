/**
 * 指标端点
 *
 * GET /metrics — Prometheus 文本格式
 * GET /metrics/summary — 人类可读摘要
 */

import { Controller, Get, Header } from '@nestjs/common';
import { MetricsService } from './metrics.service';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4')
  render(): string {
    return this.metrics.render();
  }

  @Get('summary')
  summary() {
    return { routes: this.metrics.render().split('\n').filter((l) => l.startsWith('tc_')).length };
  }
}
