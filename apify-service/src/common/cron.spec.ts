/**
 * cron 解析器单元测试
 */

import { parseCron, cronMatches, nextCronRun, parseCronField } from './cron';

describe('parseCronField', () => {
  it('解析通配符', () => {
    expect(parseCronField('*', 0, 59).length).toBe(60);
  });
  it('解析步进', () => {
    expect(parseCronField('*/5', 0, 59)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
  });
  it('解析列表', () => {
    expect(parseCronField('1,2,3', 0, 59)).toEqual([1, 2, 3]);
  });
  it('解析范围', () => {
    expect(parseCronField('10-15', 0, 59)).toEqual([10, 11, 12, 13, 14, 15]);
  });
  it('超出范围的值被过滤', () => {
    expect(parseCronField('99', 0, 59)).toEqual([]);
  });
});

describe('parseCron', () => {
  it('解析标准 5 段', () => {
    const c = parseCron('*/5 * * * *');
    expect(c).not.toBeNull();
    expect(c!.minute).toContain(0);
    expect(c!.hour).toContain(0);
  });
  it('段数不对返回 null', () => {
    expect(parseCron('*/5 * *')).toBeNull();
    expect(parseCron('')).toBeNull();
  });
});

describe('cronMatches', () => {
  it('分钟匹配', () => {
    const c = parseCron('30 9 * * *')!;
    expect(cronMatches(c, new Date('2026-08-05T09:30:00'))).toBe(true);
    expect(cronMatches(c, new Date('2026-08-05T09:31:00'))).toBe(false);
  });
  it('工作日限制', () => {
    // 周一~周五 9:30（2026-08-05 是周三）
    const c = parseCron('30 9 * * 1-5')!;
    expect(cronMatches(c, new Date('2026-08-05T09:30:00'))).toBe(true);
    // 2026-08-08 是周六
    expect(cronMatches(c, new Date('2026-08-08T09:30:00'))).toBe(false);
  });
});

describe('nextCronRun', () => {
  it('计算下一次触发时间', () => {
    const c = parseCron('*/10 * * * *')!;
    const from = new Date('2026-08-05T09:03:00');
    const next = nextCronRun(c, from)!;
    expect(next.getMinutes()).toBe(10);
  });
  it('每日任务返回次日', () => {
    const c = parseCron('0 9 * * *')!;
    const from = new Date('2026-08-05T08:00:00');
    const next = nextCronRun(c, from)!;
    expect(next.toISOString().slice(0, 10)).toBe('2026-08-05');
    expect(next.getHours()).toBe(9);
  });
});
