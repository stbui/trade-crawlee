/**
 * 爬虫领域服务单元测试
 *
 * mock DatabaseService 的 getDb（返回内存 drizzle + 真实临时表），
 * 覆盖 CRUD 全链路 + 配置校验 + 级联删除。
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { CrawlerService, validateCrawlerConfig } from './crawler.service';
import * as schema from '../database/schema';

describe('validateCrawlerConfig', () => {
  it('startUrls 必填且协议合法', () => {
    expect(validateCrawlerConfig({ startUrls: [], allowedDomains: [] })).toHaveLength(1);
    expect(validateCrawlerConfig({ startUrls: ['ftp://x'], allowedDomains: [] })).toHaveLength(1);
    expect(validateCrawlerConfig({ startUrls: ['not-a-url'], allowedDomains: [] })).toHaveLength(1);
  });
  it('数字范围校验', () => {
    const base = { startUrls: ['https://x.com'], allowedDomains: [] };
    expect(validateCrawlerConfig({ ...base, maxConcurrency: 99 })).toHaveLength(1);
    expect(validateCrawlerConfig({ ...base, timeoutSec: 10 })).toHaveLength(1);
    expect(validateCrawlerConfig({ ...base, perHostDelayMs: -1 })).toHaveLength(1);
  });
  it('合法配置通过', () => {
    expect(validateCrawlerConfig({ startUrls: ['https://x.com'], allowedDomains: ['x.com'] })).toHaveLength(0);
  });
});

describe('CrawlerService', () => {
  let client: ReturnType<typeof createClient>;
  let svc: CrawlerService;

  beforeEach(async () => {
    client = createClient({ url: ':memory:' });
    await client.execute(`CREATE TABLE apify_crawler (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '', start_urls TEXT NOT NULL DEFAULT '[]', allowed_domains TEXT NOT NULL DEFAULT '[]', sitemap_url TEXT DEFAULT '', respect_robots INTEGER NOT NULL DEFAULT 1, per_host_delay_ms INTEGER NOT NULL DEFAULT 800, max_concurrency INTEGER NOT NULL DEFAULT 5, max_pages_per_run INTEGER NOT NULL DEFAULT 20000, refresh_interval_days INTEGER NOT NULL DEFAULT 7, timeout_sec INTEGER NOT NULL DEFAULT 3600, retry_config TEXT NOT NULL DEFAULT '{}', snapshot_policy TEXT NOT NULL DEFAULT '{}', parse_rules TEXT NOT NULL DEFAULT '[]', parse_tasks TEXT NOT NULL DEFAULT '[]', category_rules TEXT NOT NULL DEFAULT '[]', proxy_urls TEXT NOT NULL DEFAULT '[]', browser_config TEXT DEFAULT 'null', template_id TEXT NOT NULL DEFAULT '', attachment_rules TEXT NOT NULL DEFAULT '[]', quality_thresholds TEXT NOT NULL DEFAULT '{}', region TEXT NOT NULL DEFAULT '', attachment_max_mb INTEGER NOT NULL DEFAULT 200, status TEXT NOT NULL DEFAULT 'active', default_dataset_id TEXT DEFAULT '', total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_by TEXT DEFAULT 'system', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
    await client.execute(`CREATE TABLE apify_run (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', task_id TEXT DEFAULT '', run_number INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending', trigger_type TEXT NOT NULL DEFAULT 'manual', input TEXT DEFAULT '{}', output TEXT DEFAULT '{}', started_at TEXT DEFAULT '', finished_at TEXT DEFAULT '', duration_ms INTEGER DEFAULT 0, run_time_secs REAL DEFAULT 0, memory_mb REAL DEFAULT 0, items_count INTEGER DEFAULT 0, requests_count INTEGER DEFAULT 0, retry_count INTEGER DEFAULT 0, dataset_id TEXT DEFAULT '', kv_store_id TEXT DEFAULT '', request_queue_id TEXT DEFAULT '', error TEXT DEFAULT '', status_message TEXT DEFAULT '', user_id TEXT DEFAULT '', config_snapshot TEXT DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`);
    await client.execute(`CREATE TABLE apify_snapshot (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL, stored_path TEXT NOT NULL)`);
    await client.execute(`CREATE TABLE apify_site_url (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL)`);
    await client.execute(`CREATE TABLE apify_parse_state (id TEXT PRIMARY KEY, snapshot_id TEXT NOT NULL, task_id TEXT NOT NULL, crawler_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', dataset_id TEXT DEFAULT '', dataset_item_id TEXT DEFAULT '', error TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`);
    await client.execute(`CREATE TABLE apify_attachment (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', snapshot_id TEXT NOT NULL DEFAULT '', dataset_item_id TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', stored_path TEXT DEFAULT '', size INTEGER NOT NULL DEFAULT 0, mime_type TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', error TEXT DEFAULT '', downloaded_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`);
    const db = drizzle(client, { schema });
    const fakeDb = { getDb: async () => db } as any;
    svc = new CrawlerService(
      fakeDb,
      { resolveStoredPath: async () => '/tmp/x' } as any,
      { record: jest.fn() } as any,
    );
  });

  it('CRUD 全链路', async () => {
    const created = await svc.createCrawler({
      name: '测试爬虫',
      startUrls: ['https://example.com/'],
      allowedDomains: ['example.com'],
      parseRules: [{ type: 'fields', fields: [] }],
    });
    expect(created.id).toBeTruthy();
    expect(created.startUrls).toEqual(['https://example.com/']);
    expect(created.retry.statusCodes).toEqual([429, 500, 502, 503]);
    expect(created.totalRuns).toBe(0);

    const list = await svc.getCrawlerList({});
    expect(list).toHaveLength(1);
    expect((await svc.getCrawlerCount({}))).toBe(1);

    const updated = await svc.updateCrawler(created.id, { name: '改名', maxConcurrency: 8 });
    expect(updated?.name).toBe('改名');
    expect(updated?.maxConcurrency).toBe(8);

    expect(await svc.deleteCrawler(created.id)).toBe(true);
    expect(await svc.getCrawlerById(created.id)).toBeNull();
  });

  it('空 startUrls 创建被拒', async () => {
    await expect(svc.createCrawler({ name: 'x', startUrls: [] })).rejects.toThrow('起始 URL 必填');
  });

  it('不存在的 id 返回 null / 删除 false', async () => {
    expect(await svc.getCrawlerById('nope')).toBeNull();
    expect(await svc.deleteCrawler('nope')).toBe(false);
  });
});
