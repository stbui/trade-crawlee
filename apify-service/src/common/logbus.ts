/**
 * Apify 实时日志总线
 *
 * 基于 Node.js EventEmitter 实现，Actor 运行期间实时推送日志和状态变更。
 * 每个 Run 可独立订阅，支持多客户端（如 SSE 流）。
 */

import { EventEmitter } from 'events';

export interface LogEntry {
  runId: string;
  level: string;
  message: string;
  detail: Record<string, unknown>;
  timestamp: string;
}

export interface StatusEntry {
  runId: string;
  status: string;
  data?: Record<string, unknown>;
  timestamp: string;
}

export class LogBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(500);
  }

  publish(entry: LogEntry): void {
    this.emit(`log:${entry.runId}`, entry);
    this.emit('log:*', entry);
  }

  subscribe(runId: string, handler: (entry: LogEntry) => void): () => void {
    const event = `log:${runId}`;
    this.on(event, handler);
    return () => this.off(event, handler);
  }

  publishStatus(
    runId: string,
    status: string,
    data?: Record<string, unknown>,
  ): void {
    const entry: StatusEntry = {
      runId,
      status,
      data,
      timestamp: new Date().toISOString(),
    };
    this.emit(`status:${runId}`, entry);
  }

  subscribeStatus(
    runId: string,
    handler: (data: StatusEntry) => void,
  ): () => void {
    const event = `status:${runId}`;
    this.on(event, handler);
    return () => this.off(event, handler);
  }
}

/** 全局单例 */
export const logBusInstance = new LogBus();
