/**
 * 运行调度器（QueuePort 内存实现）
 *
 * 每 actor 并发槽位 + FIFO 等待队列：槽位满时按优先级降序排队（同优先级先到先得），
 * 释放时直接移交给下一个等待者（槽位不空转）。
 * 接口语义即队列抽象：未来换 Redis/Kafka 实现只需替换本类，调用方不变。
 */

/** triggerType → 调度优先级（定时任务 > 任务触发 > 手动/API） */
export function priorityOfTrigger(triggerType?: string): number {
  if (triggerType === 'schedule') return 2;
  if (triggerType === 'task') return 1;
  return 0;
}

interface Waiter {
  priority: number;
  resolve: () => void;
}

export class RunScheduler {
  private readonly concurrencyMap = new Map<string, number>();
  private readonly waitQueue = new Map<string, Waiter[]>();

  constructor(private readonly maxConcurrency = 3) {}

  activeCount(actorId: string): number {
    return this.concurrencyMap.get(actorId) || 0;
  }

  queuedCount(actorId: string): number {
    return this.waitQueue.get(actorId)?.length || 0;
  }

  /** 获取执行槽位：有空位直接占用；满则入队等待（优先级降序，同优先级 FIFO） */
  async acquire(actorId: string, priority = 0): Promise<void> {
    if (this.activeCount(actorId) < this.maxConcurrency) {
      this.concurrencyMap.set(actorId, this.activeCount(actorId) + 1);
      return;
    }
    await new Promise<void>((resolve) => {
      const q = this.waitQueue.get(actorId) ?? [];
      const idx = q.findIndex((w) => w.priority < priority);
      if (idx === -1) q.push({ priority, resolve });
      else q.splice(idx, 0, { priority, resolve });
      this.waitQueue.set(actorId, q);
    });
  }

  /** 释放槽位：有等待者则直接移交（槽位保持占用），否则减一 */
  release(actorId: string): void {
    const q = this.waitQueue.get(actorId);
    if (q && q.length) {
      const next = q.shift()!;
      if (!q.length) this.waitQueue.delete(actorId);
      next.resolve();
      return;
    }
    const c = this.activeCount(actorId);
    if (c <= 1) this.concurrencyMap.delete(actorId);
    else this.concurrencyMap.set(actorId, c - 1);
  }
}
