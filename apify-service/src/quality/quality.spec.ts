/**
 * 数据质量质检引擎单元测试
 *
 * 覆盖：isEmptyValue 空值判定、pass/warn/fail 三态报告（命中率/空值率/完整性环比）、
 * 阈值来源（crawler.quality_thresholds 优先，缺省公共默认）、报告列表倒序。
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { QualityService, isEmptyValue } from './quality.service';
import * as schema from '../database/schema';

const TABLES = [
  `CREATE TABLE apify_crawler (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', template_id TEXT NOT NULL DEFAULT '', quality_thresholds TEXT NOT NULL DEFAULT '{}')`,
  `CREATE TABLE apify_quality_report (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', run_id TEXT NOT NULL DEFAULT '', scenario TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pass', metrics TEXT NOT NULL DEFAULT '{}', thresholds TEXT NOT NULL DEFAULT '{}', issues TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)`,
  `CREATE TABLE apify_dataset_item (id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', "index" INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE TABLE apify_run (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', items_count INTEGER DEFAULT 0, started_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,
];

describe('isEmptyValue — 空值判定', () => {
  it('null/undefined/空串/空白/空数组/空对象为空', () => {
    expect(isEmptyValue(null)).toBe(true);
    expect(isEmptyValue(undefined)).toBe(true);
    expect(isEmptyValue('')).toBe(true);
    expect(isEmptyValue('   ')).toBe(true);
    expect(isEmptyValue([])).toBe(true);
    expect(isEmptyValue({})).toBe(true);
  });
  it('非空值不为空', () => {
    expect(isEmptyValue('标题')).toBe(false);
    expect(isEmptyValue(0)).toBe(false);
    expect(isEmptyValue(false)).toBe(false);
    expect(isEmptyValue([1])).toBe(false);
    expect(isEmptyValue({ a: 1 })).toBe(false);
  });
});

describe('QualityService — 报告生成', () => {
  let client: ReturnType<typeof createClient>;
  let svc: QualityService;

  beforeEach(async () => {
    client = createClient({ url: ':memory:' });
    for (const sql of TABLES) await client.execute(sql);
    const db = drizzle(client, { schema });
    svc = new QualityService({ getDb: async () => db } as any);
    // 站点：announcement 场景模板，默认阈值
    await client.execute({
      sql: `INSERT INTO apify_crawler (id, name, template_id, quality_thresholds) VALUES ('c1', '站点', 'announcement', '{}')`,
    });
  });

  const insertItem = async (data: Record<string, unknown>) => {
    await client.execute({
      sql: `INSERT INTO apify_dataset_item (id, dataset_id, data, "index", hash, created_at) VALUES (?, 'ds1', ?, 0, '', '')`,
      args: [Math.random().toString(36).slice(2), JSON.stringify(data)],
    });
  };

  const insertRun = async (id: string, items: number) => {
    await client.execute({
      sql: `INSERT INTO apify_run (id, actor_id, crawler_id, status, items_count, created_at, updated_at) VALUES (?, '', 'c1', 'succeeded', ?, '', '')`,
      args: [id, items],
    });
  };

  it('全部达标 → pass，无问题', async () => {
    await insertItem({ title: '标题', content: '正文', publishAt: '2026-01-01', sourceUrl: 'https://x.gov.cn/1' });
    const report = await svc.generateReport('c1', 'run-cur', 'ds1', { done: 5, failed: 0, newItems: 1 });
    expect(report.status).toBe('pass');
    expect(report.metrics.hitRate).toBe(1);
    expect(report.metrics.totalItems).toBe(1);
    expect(report.issues).toHaveLength(0);
    expect(report.thresholds.minHitRate).toBe(0.8); // 默认阈值
  });

  it('命中率低于阈值 → fail + 疑似改版提示', async () => {
    const report = await svc.generateReport('c1', 'run-x', '', { done: 1, failed: 9, newItems: 0 });
    expect(report.status).toBe('fail');
    expect(report.metrics.hitRate).toBe(0.1);
    expect(report.issues.some((i) => i.type === 'hitRate' && i.level === 'fail')).toBe(true);
    expect(report.issues.some((i) => i.type === 'siteChange')).toBe(true);
  });

  it('空值率超阈值 → fail（required 字段缺失统计）', async () => {
    await insertItem({ title: '有标题', content: '', publishAt: null, sourceUrl: 'https://x.gov.cn/2' });
    const report = await svc.generateReport('c1', 'run-x', 'ds1', { done: 1, failed: 0, newItems: 1 });
    // announcement required：title/content/publishAt/sourceUrl → 2/4 空 = 0.5 > 0.3
    expect(report.status).toBe('fail');
    expect(report.metrics.emptyRate).toBe(0.5);
    expect(report.issues.some((i) => i.type === 'emptyRate')).toBe(true);
  });

  it('数据总量环比骤降 → fail（completeness）', async () => {
    await insertRun('run-prev', 100);
    await insertItem({ title: 't', content: 'c', publishAt: 'x', sourceUrl: 'u' });
    const report = await svc.generateReport('c1', 'run-cur', 'ds1', { done: 1, failed: 0, newItems: 1 });
    // prev=100, cur=1 → drop 0.99 > 0.5
    expect(report.status).toBe('fail');
    expect(report.metrics.dropRate).toBeCloseTo(0.99);
    expect(report.issues.some((i) => i.type === 'completeness' && i.level === 'fail')).toBe(true);
  });

  it('本轮零新增且有存量 → warn（疑似解析失效）', async () => {
    await insertRun('run-prev', 1);
    await insertItem({ title: 't', content: 'c', publishAt: 'x', sourceUrl: 'u' });
    const report = await svc.generateReport('c1', 'run-cur', 'ds1', { done: 1, failed: 0, newItems: 0 });
    expect(report.status).toBe('warn');
    expect(report.issues.some((i) => i.type === 'completeness' && i.level === 'warn')).toBe(true);
  });

  it('无场景（templateId 为空）→ 空值率跳过，其余正常', async () => {
    await client.execute({ sql: `UPDATE apify_crawler SET template_id = '' WHERE id = 'c1'` });
    const report = await svc.generateReport('c1', 'run-x', 'ds1', { done: 2, failed: 0, newItems: 2 });
    expect(report.metrics.emptyRate).toBeNull();
    expect(report.scenario).toBe('');
  });

  it('自定义阈值优先于默认', async () => {
    await client.execute({
      sql: `UPDATE apify_crawler SET quality_thresholds = '{"minHitRate":0.5,"maxEmptyRate":0.1,"completenessDrop":0.2}' WHERE id = 'c1'`,
    });
    const report = await svc.generateReport('c1', 'run-x', '', { done: 6, failed: 4, newItems: 0 }); // hitRate 0.6
    expect(report.thresholds.minHitRate).toBe(0.5);
    expect(report.status).toBe('pass'); // 0.6 > 0.5
  });

  it('同 run 重复生成不幂等但列表倒序返回', async () => {
    await svc.generateReport('c1', 'r1', '', { done: 1, failed: 0, newItems: 0 });
    await svc.generateReport('c1', 'r2', '', { done: 2, failed: 0, newItems: 0 });
    const { items, total } = await svc.list('c1');
    expect(total).toBe(2);
    expect(items[0].runId).toBe('r2'); // 最新在前
    expect(items[0].metrics.hitRate).toBe(1);
  });
});
