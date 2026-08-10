/**
 * 政务平台：内置模板 + 实例化 单元测试
 *
 * 覆盖：域名规范化、模板完整性（场景/字段名/规则/附件正则/质检阈值）、
 * 实例化全链路（内存库：种子 + 建站 → crawler 含预置任务/附件规则/质检阈值）。
 */
import { BadRequestException } from '@nestjs/common';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { BUILTIN_TEMPLATES, normalizeSiteDomain } from './templates';
import { GOV_SCENARIOS, getGovScenarioFields, isGovScenarioId } from './scenarios';
import { parseParseRules } from '../parse/parse-rules';
import { GovTemplateService } from './gov-template.service';
import { CrawlerService } from '../crawler/crawler.service';
import * as schema from '../database/schema';

const CRAWLER_TABLE_SQL = `CREATE TABLE apify_crawler (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '', start_urls TEXT NOT NULL DEFAULT '[]', allowed_domains TEXT NOT NULL DEFAULT '[]', sitemap_url TEXT DEFAULT '', respect_robots INTEGER NOT NULL DEFAULT 1, per_host_delay_ms INTEGER NOT NULL DEFAULT 800, max_concurrency INTEGER NOT NULL DEFAULT 5, max_pages_per_run INTEGER NOT NULL DEFAULT 20000, refresh_interval_days INTEGER NOT NULL DEFAULT 7, timeout_sec INTEGER NOT NULL DEFAULT 3600, retry_config TEXT NOT NULL DEFAULT '{}', snapshot_policy TEXT NOT NULL DEFAULT '{}', parse_rules TEXT NOT NULL DEFAULT '[]', parse_tasks TEXT NOT NULL DEFAULT '[]', category_rules TEXT NOT NULL DEFAULT '[]', proxy_urls TEXT NOT NULL DEFAULT '[]', browser_config TEXT DEFAULT 'null', template_id TEXT NOT NULL DEFAULT '', attachment_rules TEXT NOT NULL DEFAULT '[]', quality_thresholds TEXT NOT NULL DEFAULT '{}', region TEXT NOT NULL DEFAULT '', attachment_max_mb INTEGER NOT NULL DEFAULT 200, status TEXT NOT NULL DEFAULT 'active', default_dataset_id TEXT DEFAULT '', total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_by TEXT DEFAULT 'system', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`;

describe('normalizeSiteDomain — 域名规范化', () => {
  it('裸域名补协议、去 www', () => {
    expect(normalizeSiteDomain('czggzy.czs.gov.cn')).toEqual({
      host: 'czggzy.czs.gov.cn',
      url: 'https://czggzy.czs.gov.cn/',
    });
    expect(normalizeSiteDomain('www.xx.gov.cn')).toEqual({ host: 'xx.gov.cn', url: 'https://xx.gov.cn/' });
  });

  it('带协议与路径保留路径', () => {
    expect(normalizeSiteDomain('https://xx.gov.cn/zwgk/')).toEqual({
      host: 'xx.gov.cn',
      url: 'https://xx.gov.cn/zwgk/',
    });
  });

  it('协议缺失时按 https 处理', () => {
    expect(normalizeSiteDomain('xx.gov.cn/zwgk')).toEqual({ host: 'xx.gov.cn', url: 'https://xx.gov.cn/zwgk' });
  });

  it('非法域名抛错', () => {
    expect(() => normalizeSiteDomain('')).toThrow();
    expect(() => normalizeSiteDomain('not a domain')).toThrow();
  });
});

describe('BUILTIN_TEMPLATES — 模板完整性', () => {
  it('五大场景模板齐全且 id 对齐场景', () => {
    const ids = BUILTIN_TEMPLATES.map((t) => t.id).sort();
    expect(ids).toEqual(Object.keys(GOV_SCENARIOS).sort());
    for (const t of BUILTIN_TEMPLATES) {
      expect(t.scenario).toBe(t.id);
      expect(t.builtin).toBe(true);
    }
  });

  it('suggestedTasks：id 合法、name 必填、rules 可解析', () => {
    for (const t of BUILTIN_TEMPLATES) {
      expect(t.config.suggestedTasks.length).toBeGreaterThan(0);
      for (const task of t.config.suggestedTasks) {
        expect(task.id).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(task.name.length).toBeGreaterThan(0);
        const parsed = parseParseRules(task.rules);
        expect(parsed.length).toBeGreaterThan(0);
      }
    }
  });

  it('字段名全部为标准字段（公共核 + 场景扩展）', () => {
    for (const t of BUILTIN_TEMPLATES) {
      const standard = new Set(getGovScenarioFields(t.scenario).map((f) => f.name));
      for (const task of t.config.suggestedTasks) {
        for (const rule of task.rules) {
          for (const f of rule.fields ?? []) {
            expect(standard.has(f.name)).toBe(true);
          }
        }
      }
    }
  });

  it('title 骨架可直出（h1 选择器）', () => {
    for (const t of BUILTIN_TEMPLATES) {
      const rule = t.config.suggestedTasks[0].rules.find((r) => r.type === 'fields' && r.urlPattern);
      expect(rule?.fields?.some((f) => f.name === 'title' && f.selector === 'h1')).toBe(true);
    }
  });

  it('附件规则非空且为正则', () => {
    for (const t of BUILTIN_TEMPLATES) {
      expect(t.config.attachmentRules.length).toBeGreaterThan(0);
      for (const r of t.config.attachmentRules) {
        expect(() => new RegExp(r)).not.toThrow();
      }
    }
  });

  it('质检阈值在合理区间', () => {
    for (const t of BUILTIN_TEMPLATES) {
      const q = t.config.qualityThresholds;
      expect(q.minHitRate).toBeGreaterThan(0);
      expect(q.minHitRate).toBeLessThanOrEqual(1);
      expect(q.maxEmptyRate).toBeGreaterThanOrEqual(0);
      expect(q.maxEmptyRate).toBeLessThan(1);
      expect(q.completenessDrop).toBeGreaterThan(0);
      expect(q.completenessDrop).toBeLessThan(1);
    }
  });

  it('场景分类码表用于 category 映射（announcement 有通知公告）', () => {
    expect(GOV_SCENARIOS.announcement.categories.map((c) => c.label)).toContain('通知公告');
    expect(GOV_SCENARIOS.tender.categories.map((c) => c.label)).toContain('政府采购');
  });
});

describe('GovTemplateService.instantiate — 实例化建站', () => {
  let svc: GovTemplateService;

  beforeEach(async () => {
    const client = createClient({ url: ':memory:' });
    await client.execute(
      `CREATE TABLE gov_template (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', scenario TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', builtin INTEGER NOT NULL DEFAULT 1, enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    );
    await client.execute(CRAWLER_TABLE_SQL);
    await client.execute(`CREATE TABLE apify_run (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', task_id TEXT DEFAULT '', run_number INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending', trigger_type TEXT NOT NULL DEFAULT 'manual', input TEXT DEFAULT '{}', output TEXT DEFAULT '{}', started_at TEXT DEFAULT '', finished_at TEXT DEFAULT '', duration_ms INTEGER DEFAULT 0, run_time_secs REAL DEFAULT 0, memory_mb REAL DEFAULT 0, items_count INTEGER DEFAULT 0, requests_count INTEGER DEFAULT 0, retry_count INTEGER DEFAULT 0, dataset_id TEXT DEFAULT '', kv_store_id TEXT DEFAULT '', request_queue_id TEXT DEFAULT '', error TEXT DEFAULT '', status_message TEXT DEFAULT '', user_id TEXT DEFAULT '', config_snapshot TEXT DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`);
    await client.execute(`CREATE TABLE apify_snapshot (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL, stored_path TEXT NOT NULL)`);
    await client.execute(`CREATE TABLE apify_site_url (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL)`);
    await client.execute(`CREATE TABLE apify_parse_state (id TEXT PRIMARY KEY, snapshot_id TEXT NOT NULL, task_id TEXT NOT NULL, crawler_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', dataset_id TEXT DEFAULT '', dataset_item_id TEXT DEFAULT '', error TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`);
    const db = drizzle(client, { schema });
    const fakeDb = { getDb: async () => db } as any;
    const crawlerSvc = new CrawlerService(
      fakeDb,
      { resolveStoredPath: async () => '/tmp/x' } as any,
      { record: jest.fn() } as any,
    );
    svc = new GovTemplateService(fakeDb, crawlerSvc);
    await svc.seedBuiltins();
  });

  it('种子幂等且模板可查', async () => {
    const list = await svc.list();
    expect(list).toHaveLength(5);
    await svc.seedBuiltins();
    expect(await svc.list()).toHaveLength(5);
    expect(await svc.getTemplate('tender')).not.toBeNull();
    expect(await svc.getTemplate('nope')).toBeNull();
  });

  it('实例化生成 crawler：预置任务/附件规则/质检阈值/templateId 落库', async () => {
    const crawler = await svc.instantiate('tender', { domain: 'czggzy.czs.gov.cn', name: '郴州交易中心' });
    expect(crawler.id).toBeTruthy();
    expect(crawler.name).toBe('郴州交易中心');
    expect(crawler.templateId).toBe('tender');
    expect(crawler.startUrls).toEqual(['https://czggzy.czs.gov.cn/']);
    expect(crawler.allowedDomains).toEqual(['czggzy.czs.gov.cn']);
    expect(Array.isArray(crawler.parseTasks)).toBe(true);
    expect((crawler.parseTasks as any[])[0]?.id).toBe('default');
    expect(crawler.attachmentRules.length).toBeGreaterThan(0);
    expect(crawler.qualityThresholds).toMatchObject({ minHitRate: 0.8 });
    // 持久化回读一致
    const reloaded = await svc['crawlerService'].getCrawlerById(crawler.id);
    expect(reloaded?.templateId).toBe('tender');
  });

  it('带路径域名保留起始路径', async () => {
    const crawler = await svc.instantiate('announcement', { domain: 'https://xx.gov.cn/zwgk/' });
    expect(crawler.startUrls).toEqual(['https://xx.gov.cn/zwgk/']);
    expect(crawler.allowedDomains).toEqual(['xx.gov.cn']);
  });

  it('未知模板 / 非法域名抛 BadRequest', async () => {
    await expect(svc.instantiate('nope', { domain: 'x.gov.cn' })).rejects.toThrow(BadRequestException);
    await expect(svc.instantiate('tender', { domain: '' })).rejects.toThrow(BadRequestException);
  });
});
