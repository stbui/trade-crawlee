/**
 * 轻量指标服务（进程内计数器，Prometheus 文本格式）
 *
 * 提供请求量/延迟/错误率等运行时指标，GET /metrics 暴露。
 * 企业部署可接 Prometheus 抓取；单机可直接 curl 查看。
 */

import { Injectable, Logger } from '@nestjs/common';

interface Counter {
  count: number;
  lastTs: number;
}

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  /** 请求计数：key = method:path 模式（* 聚合） */
  private requests = new Map<string, Counter>();
  private errors = new Map<string, Counter>();
  private latencyTotalMs = 0;
  private latencyCount = 0;
  private startTime = Date.now();

  /** 记录一次请求 */
  recordRequest(method: string, path: string, status: number, durationMs: number): void {
    // 聚合到路径模式（数字 ID 归一化为 :id，避免指标爆炸）
    const pattern = path
      .split('/')
      .map((seg) => (/^[0-9a-f-]{8,}$/i.test(seg) ? ':id' : seg))
      .join('/');
    const key = `${method} ${pattern}`;

    const c = this.requests.get(key) || { count: 0, lastTs: 0 };
    c.count++;
    c.lastTs = Date.now();
    this.requests.set(key, c);

    this.latencyTotalMs += durationMs;
    this.latencyCount++;

    if (status >= 400) {
      const e = this.errors.get(key) || { count: 0, lastTs: 0 };
      e.count++;
      e.lastTs = Date.now();
      this.errors.set(key, e);
    }
  }

  /** Prometheus 文本格式输出 */
  render(): string {
    const lines: string[] = [];
    lines.push('# HELP tc_http_requests_total HTTP 请求总数');
    lines.push('# TYPE tc_http_requests_total counter');
    for (const [key, c] of this.requests) {
      lines.push(`tc_http_requests_total{route="${key}"} ${c.count}`);
    }
    lines.push('# HELP tc_http_errors_total HTTP 错误数（>=400）');
    lines.push('# TYPE tc_http_errors_total counter');
    for (const [key, c] of this.errors) {
      lines.push(`tc_http_errors_total{route="${key}"} ${c.count}`);
    }
    lines.push('# HELP tc_http_latency_avg_ms 平均响应延迟');
    lines.push('# TYPE tc_http_latency_avg_ms gauge');
    lines.push(`tc_http_latency_avg_ms ${this.latencyCount ? Math.round(this.latencyTotalMs / this.latencyCount) : 0}`);
    lines.push('# HELP tc_uptime_seconds 进程运行秒数');
    lines.push('# TYPE tc_uptime_seconds gauge');
    lines.push(`tc_uptime_seconds ${Math.round((Date.now() - this.startTime) / 1000)}`);
    return lines.join('\n') + '\n';
  }
}
