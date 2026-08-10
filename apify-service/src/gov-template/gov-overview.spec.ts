/**
 * 站点运维总览聚合单元测试
 *
 * 覆盖：数据量/快照/附件聚合、健康判定（报告 pass/warn/fail + 无报告兜底）、
 * 异常清单、趋势分组、空库容错。
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { GovOverviewService } from './gov-overview.service';
import * as schema from '../database/schema';

const TABLES = [
  `CREATE TABLE apify_crawler (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '', start_urls TEXT NOT NULL DEFAULT '[]', allowed_domains TEXT NOT NULL DEFAULT '[]', sitemap_url TEXT DEFAULT '', respect_robots INTEGER NOT NULL DEFAULT 1, per_host_delay_ms INTEGER NOT NULL DEFAULT 800, max_concurrency INTEGER NOT NULL DEFAULT 5, max_pages_per_run INTEGER NOT NULL DEFAULT 20000, refresh_interval_days INTEGER NOT NULL DEFAULT 7, timeout_sec INTEGER NOT NULL DEFAULT 3600, retry_config TEXT NOT NULL DEFAULT '{}', snapshot_policy TEXT NOT NULL DEFAULT '{}', parse_rules TEXT NOT NULL DEFAULT '[]', parse_tasks TEXT NOT NULL DEFAULT '[]', category_rules TEXT NOT NULL DEFAULT '[]', proxy_urls TEXT NOT NULL DEFAULT '[]', browser_config TEXT DEFAULT 'null', template_id TEXT NOT NULL DEFAULT '', attachment_rules TEXT NOT NULL DEFAULT '[]', quality_thresholds TEXT NOT NULL DEFAULT '{}', region TEXT NOT NULL DEFAULT '', attachment_max_mb INTEGER NOT NULL DEFAULT 200, status TEXT NOT NULL DEFAULT 'active', default_dataset_id TEXT DEFAULT '', total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_by TEXT DEFAULT 'system', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE apify_dataset (id TEXT PRIMARY KEY, name TEXT DEFAULT '', actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', run_id TEXT DEFAULT '', item_count INTEGER DEFAULT 0, cleaned INTEGER DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE TABLE apify_dataset_item (id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', "index" INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE TABLE apify_snapshot (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL, url TEXT NOT NULL, sha256 TEXT NOT NULL, stored_path TEXT NOT NULL, fetched_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE apify_attachment (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', snapshot_id TEXT NOT NULL DEFAULT '', dataset_item_id TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', stored_path TEXT DEFAULT '', size INTEGER NOT NULL DEFAULT 0, mime_type TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', error TEXT DEFAULT '', downloaded_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE apify_quality_report (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', run_id TEXT NOT NULL DEFAULT '', scenario TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pass', metrics TEXT NOT NULL DEFAULT '{}', thresholds TEXT NOT NULL DEFAULT '{}', issues TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)`,
];

describe('GovOverviewService — 站点总览聚合', () => {
  let client: ReturnType<typeof createClient>;
  let svc: GovOverviewService;

  beforeEach(async () => {
    client = createClient({ url: ':memory:' });
    for (const sqlText of TABLES) await client.execute(sqlText);
    const db = drizzle(client, { schema });
    svc = new GovOverviewService(
      { getDb: async () => db } as any,
      { getCrawlerById: jest.fn().mockResolvedValue(null) } as any,
      { cleanupSnapshots: jest.fn().mockResolvedValue({ deletedRows: 0, deletedFiles: 0 }) } as any,
    );
  });

  const addCrawler = async (id: string, extra: Record<string, string> = {}) => {
    await client.execute({
      sql: `INSERT INTO apify_crawler (id, name, description, template_id, total_runs, last_run_status, created_at, updated_at) VALUES (?, ?, '', ?, ?, ?, ?, ?)`,
      args: [id, extra.name ?? `站点${id}`, extra.template_id ?? 'announcement', extra.total_runs ?? 0, extra.last_run_status ?? '', '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z'],
    });
  };
  const addItem = async (datasetId: string, created = '2026-08-10T01:00:00Z') => {
    await client.execute({
      sql: `INSERT INTO apify_dataset_item (id, dataset_id, data, "index", hash, created_at) VALUES (?, ?, '{}', 0, '', ?)`,
      args: [Math.random().toString(36).slice(2), datasetId, created],
    });
  };
  const addDataset = async (id: string, crawlerId: string) => {
    await client.execute({
      sql: `INSERT INTO apify_dataset (id, name, actor_id, crawler_id, item_count, cleaned, created_at) VALUES (?, 'results-?', 'x', ?, 0, 0, '')`,
      args: [id, crawlerId],
    });
  };
  const addReport = async (crawlerId: string, status: string, issues: unknown[], created: string) => {
    await client.execute({
      sql: `INSERT INTO apify_quality_report (id, crawler_id, run_id, scenario, status, metrics, thresholds, issues, created_at) VALUES (?, ?, 'r', '', ?, '{}', '{}', ?, ?)`,
      args: [Math.random().toString(36).slice(2), crawlerId, status, JSON.stringify(issues), created],
    });
  };

  it('空库容错：站点/磁盘/趋势字段齐备', async () => {
    const data = await svc.overview();
    expect(data.sites).toHaveLength(0);
    expect(data.totals.sites).toBe(0);
    expect(data.disk.snapshotsBytes).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(data.trends)).toBe(true);
    expect(data.failIssues).toHaveLength(0);
  });

  it('聚合数据量/快照/附件并按最新报告判定健康', async () => {
    await addCrawler('c1');
    await addCrawler('c2');
    await addDataset('ds1', 'c1');
    await addItem('ds1');
    await addItem('ds1');
    await client.execute({
      sql: `INSERT INTO apify_snapshot (id, crawler_id, site_id, url, sha256, stored_path, fetched_at, created_at, updated_at) VALUES ('s1', 'c1', 'c1', 'https://x/1', 'a', 'p', '', '', '')`,
    });
    await client.execute({
      sql: `INSERT INTO apify_attachment (id, crawler_id, snapshot_id, dataset_item_id, url, name, source_url, status, created_at, updated_at) VALUES ('a1', 'c1', 's1', '', 'https://x/f.pdf', 'f.pdf', '', 'done', '', ''), ('a2', 'c1', 's1', '', 'https://x/g.pdf', 'g.pdf', '', 'failed', '', '')`,
    });
    await addReport('c1', 'fail', [{ type: 'emptyRate', level: 'fail', message: '空值率 50%' }], '2026-08-10T00:00:00Z');
    await addReport('c1', 'pass', [], '2026-08-09T00:00:00Z');
    await addReport('c2', 'warn', [{ type: 'completeness', level: 'warn', message: '零新增' }], '2026-08-10T00:00:00Z');

    const data = await svc.overview();
    const c1 = data.sites.find((s) => s.crawlerId === 'c1')!;
    const c2 = data.sites.find((s) => s.crawlerId === 'c2')!;
    expect(c1.dataItems).toBe(2);
    expect(c1.snapshotCount).toBe(1);
    expect(c1.attachmentCount).toBe(2);
    expect(c1.attachmentFailed).toBe(1);
    // 最新报告 fail → unhealthy；c2 warn → warning
    expect(c1.health).toBe('unhealthy');
    expect(c2.health).toBe('warning');
    expect(data.totals.healthy).toBe(0);
    expect(data.totals.warning).toBe(1);
    expect(data.totals.unhealthy).toBe(1);
    expect(data.totals.dataItems).toBe(2);
    // 异常清单：c1 fail 报告（c2 是 warn 也有问题 → 也在清单，但 status 为 warn）
    expect(data.failIssues).toHaveLength(2);
    expect(data.failIssues.find((f) => f.crawlerId === 'c1')?.issues[0].type).toBe('emptyRate');
  });

  it('无报告时按最近运行状态兜底', async () => {
    await addCrawler('c1', { last_run_status: 'failed', total_runs: '3' });
    await addCrawler('c2', { last_run_status: 'succeeded', total_runs: '3' });
    await addCrawler('c3', { total_runs: '0' });
    const data = await svc.overview();
    expect(data.sites.find((s) => s.crawlerId === 'c1')?.health).toBe('unhealthy');
    expect(data.sites.find((s) => s.crawlerId === 'c2')?.health).toBe('unknown');
    expect(data.sites.find((s) => s.crawlerId === 'c3')?.health).toBe('unknown');
  });

  it('趋势按日期分组汇总', async () => {
    await addCrawler('c1');
    await addDataset('ds1', 'c1');
    await addItem('ds1', '2026-08-08T01:00:00Z');
    await addItem('ds1', '2026-08-08T02:00:00Z');
    await addItem('ds1', '2026-08-10T01:00:00Z');
    const data = await svc.overview();
    const day8 = data.trends.find((t) => t.date === '2026-08-08');
    const day10 = data.trends.find((t) => t.date === '2026-08-10');
    expect(day8?.count).toBe(2);
    expect(day10?.count).toBe(1);
  });
});
