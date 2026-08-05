import { migrateSiteActorToCrawler } from './crawler-migration';

const siteActor = {
  id: 'abc123',
  name: '测试整站',
  description: 'desc',
  httpTemplate: JSON.stringify({
    mode: 'site',
    site: {
      startUrls: ['https://example.com/'],
      allowedDomains: ['example.com'],
      respectRobots: true,
      sitemapUrl: 'https://example.com/sitemap.xml',
      perHostDelayMs: 500,
      maxConcurrency: 3,
      maxPagesPerRun: 1000,
      refreshIntervalDays: 3,
      timeoutSec: 120,
      retry: { maxRetries: 5, statusCodes: [429, 500] },
      snapshot: { keepVersionsPerUrl: 2, maxAgeDays: 30, storeHeaders: false },
      browser: null,
      proxyUrls: ['http://proxy:8888'],
    },
    parseRules: [{ type: 'fields', match: '/detail', fields: [{ name: 'title', selector: 'h1' }] }],
  }),
  status: 'active',
  createdBy: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

describe('crawler-migration', () => {
  it('id 沿用 actor id（快照路径/dataset 名零迁移）', () => {
    expect(migrateSiteActorToCrawler(siteActor).id).toBe('abc123');
  });

  it('site 配置字段逐一映射', () => {
    const c = migrateSiteActorToCrawler(siteActor);
    expect(JSON.parse(c.startUrls)).toEqual(['https://example.com/']);
    expect(JSON.parse(c.allowedDomains)).toEqual(['example.com']);
    expect(c.sitemapUrl).toBe('https://example.com/sitemap.xml');
    expect(c.respectRobots).toBe(1);
    expect(c.perHostDelayMs).toBe(500);
    expect(c.maxConcurrency).toBe(3);
    expect(c.maxPagesPerRun).toBe(1000);
    expect(c.refreshIntervalDays).toBe(3);
    expect(c.timeoutSec).toBe(120);
    expect(JSON.parse(c.retryConfig)).toEqual({ maxRetries: 5, statusCodes: [429, 500] });
    expect(JSON.parse(c.snapshotPolicy)).toEqual({ keepVersionsPerUrl: 2, maxAgeDays: 30, storeHeaders: false });
    expect(JSON.parse(c.proxyUrls)).toEqual(['http://proxy:8888']);
    expect(JSON.parse(c.browserConfig)).toBeNull();
  });

  it('parseRules 从 httpTemplate 提取', () => {
    const c = migrateSiteActorToCrawler(siteActor);
    const rules = JSON.parse(c.parseRules);
    expect(rules).toHaveLength(1);
    expect(rules[0].type).toBe('fields');
  });

  it('缺省字段回退默认配置', () => {
    const c = migrateSiteActorToCrawler({
      ...siteActor,
      httpTemplate: JSON.stringify({ mode: 'site' }),
    });
    expect(JSON.parse(c.startUrls)).toEqual([]);
    expect(c.perHostDelayMs).toBe(800);
    expect(c.maxConcurrency).toBe(5);
    expect(c.timeoutSec).toBe(3600);
    expect(JSON.parse(c.parseRules)).toEqual([]);
  });

  it('非法 httpTemplate 容错', () => {
    const c = migrateSiteActorToCrawler({ ...siteActor, httpTemplate: 'not-json' });
    expect(c.id).toBe('abc123');
    expect(JSON.parse(c.parseRules)).toEqual([]);
  });
});
