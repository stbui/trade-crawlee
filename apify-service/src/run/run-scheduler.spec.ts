/**
 * 运行调度器单元测试
 *
 * 覆盖：并发槽位上限、FIFO 排队、优先级插队（schedule > task > manual）、
 * 释放移交不空转、优先级映射函数。
 */
import { RunScheduler, priorityOfTrigger } from './run-scheduler';

describe('priorityOfTrigger — 优先级映射', () => {
  it('schedule > task > 手动/API', () => {
    expect(priorityOfTrigger('schedule')).toBe(2);
    expect(priorityOfTrigger('task')).toBe(1);
    expect(priorityOfTrigger('manual')).toBe(0);
    expect(priorityOfTrigger('API')).toBe(0);
    expect(priorityOfTrigger(undefined)).toBe(0);
  });
});

describe('RunScheduler — 并发槽位与排队', () => {
  it('空位直接占用，超限排队 FIFO', async () => {
    const s = new RunScheduler(2);
    await s.acquire('a');
    await s.acquire('a');
    expect(s.activeCount('a')).toBe(2);
    expect(s.queuedCount('a')).toBe(0);

    // 第三个等待者入队
    const p3 = s.acquire('a');
    expect(s.queuedCount('a')).toBe(1);
    const p4 = s.acquire('a');
    expect(s.queuedCount('a')).toBe(2);
    expect(s.activeCount('a')).toBe(2); // 槽位仍满

    // 释放一个 → FIFO 唤醒最早等待者（p3），槽位不空转
    s.release('a');
    await p3;
    expect(s.queuedCount('a')).toBe(1);
    expect(s.activeCount('a')).toBe(2);
    s.release('a');
    await p4;
    expect(s.activeCount('a')).toBe(2);
    s.release('a');
    s.release('a');
    expect(s.activeCount('a')).toBe(0);
    expect(s.queuedCount('a')).toBe(0);
  });

  it('优先级插队：高优先级等待者先被唤醒', async () => {
    const s = new RunScheduler(1);
    await s.acquire('a');
    const order: string[] = [];

    const low1 = s.acquire('a', 0).then(() => order.push('low1'));
    const low2 = s.acquire('a', 0).then(() => order.push('low2'));
    const high = s.acquire('a', 2).then(() => order.push('high'));
    const mid = s.acquire('a', 1).then(() => order.push('mid'));

    s.release('a');
    await high;
    expect(order).toEqual(['high']); // 高优先级最先
    s.release('a');
    await mid;
    expect(order).toEqual(['high', 'mid']);
    s.release('a');
    await low1;
    s.release('a');
    await low2;
    expect(order).toEqual(['high', 'mid', 'low1', 'low2']); // 同优先级 FIFO
  });

  it('不同 actor 独立排队', async () => {
    const s = new RunScheduler(1);
    await s.acquire('a');
    await s.acquire('b');
    const pa = s.acquire('a');
    const pb = s.acquire('b');
    expect(s.queuedCount('a')).toBe(1);
    expect(s.queuedCount('b')).toBe(1);
    s.release('a');
    await pa;
    s.release('a');
    s.release('b');
    await pb;
    s.release('b');
    expect(s.activeCount('a')).toBe(0);
    expect(s.activeCount('b')).toBe(0);
  });
});
