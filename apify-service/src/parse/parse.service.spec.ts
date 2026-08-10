/**
 * 离线解析服务（模块 B）单元测试
 *
 * mock 四个依赖服务，覆盖 runParsePhase 编排：
 * 增量/full 模式、幂等去重、list 链接回注 frontier、charset 解码、失败隔离。
 */

import { ParseService } from './parse.service';
import * as iconv from 'iconv-lite';

type Services = ReturnType<typeof makeServices>;

function makeServices() {
  return {
    snapshotService: {
      listSnapshots: jest.fn(),
      getSnapshotContent: jest.fn(),
      updateParseStatus: jest.fn().mockResolvedValue(undefined),
      upsertParseTaskState: jest.fn().mockResolvedValue(undefined),
    },
    frontierService: {
      isAllowed: jest.fn((_url: string) => true),
      enqueueUrls: jest.fn().mockResolvedValue(undefined),
    },
    crawlService: {
      filterByRobots: jest.fn((urls: string[]) => Promise.resolve(urls)),
    },
    datasetService: {
      getDatasetByName: jest.fn().mockResolvedValue(null),
      createDataset: jest.fn().mockResolvedValue({ id: 'ds-created' }),
      appendDatasetItem: jest.fn().mockResolvedValue({ id: 'item' }),
    },
    attachmentService: {
      recordAttachments: jest.fn().mockResolvedValue(undefined),
      downloadPending: jest.fn().mockResolvedValue({ downloaded: 0, failed: 0, skipped: 0 }),
    },
    tenderIndexService: {
      upsert: jest.fn().mockResolvedValue(undefined),
    },
  };
}

function makeSvc(s: Services) {
  return new ParseService(
    s.snapshotService as any,
    s.frontierService as any,
    s.crawlService as any,
    s.datasetService as any,
    { getDb: jest.fn().mockResolvedValue({ update: jest.fn().mockReturnValue({ set: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }) }) }) } as any,
    s.attachmentService as any,
    s.tenderIndexService as any,
  );
}

/** 构造 site 模式 actor：parseRules 合成 default 解析任务（与后端迁移语义一致） */
function makeActor(parseRules: unknown, site?: Record<string, unknown>) {
  return {
    id: 'site1',
    httpTemplate: {
      parseRules,
      parseTasks: [{ id: 'default', name: '默认解析', rules: Array.isArray(parseRules) ? parseRules : [] }],
      site: { allowedDomains: [], respectRobots: true, ...site },
    },
  };
}

/** 构造显式多任务的 actor */
function makeActorWithTasks(tasks: unknown[], site?: Record<string, unknown>) {
  return {
    id: 'site1',
    httpTemplate: { parseTasks: tasks, site: { allowedDomains: [], respectRobots: true, ...site } },
  };
}

/** 构造快照行（parseOne 从 getSnapshotContent 取 row/body） */
function snapshotRow(over: Record<string, unknown> = {}) {
  return {
    id: 's1',
    siteId: 'site1',
    url: 'https://x.com/detail/1',
    charset: 'utf-8',
    sha256: 'a'.repeat(64),
    fetchedAt: '2026-08-05T00:00:00.000Z',
    storedPath: '2026/08/aa/a'.repeat(32) + '.html.gz',
    ...over,
  };
}

const EMPTY_STATS = {
  total: 0, done: 0, skipped: 0, failed: 0,
  newItems: 0, duplicateItems: 0, linksFound: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('runParsePhase — 模式与分页', () => {
  it('增量模式：仅扫描 pending（含 failed 重试）快照', async () => {
    const s = makeServices();
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(makeActor([]), 'run1', {}, 'ds1');

    expect(s.snapshotService.listSnapshots).toHaveBeenCalledWith({
      siteId: 'site1', taskId: 'default', parseStatus: 'pending', parseFailedIncluded: true,
      cursor: undefined, orderById: true, limit: 100,
    });
    expect(r).toEqual(EMPTY_STATS);
  });

  it('full 模式：扫描全部快照（全量重放）', async () => {
    const s = makeServices();
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    const svc = makeSvc(s);

    await svc.runParsePhase(makeActor([]), 'run1', { full: true }, 'ds1');

    expect(s.snapshotService.listSnapshots).toHaveBeenCalledWith(
      expect.objectContaining({ parseStatus: undefined, parseFailedIncluded: false }),
    );
  });

  it('input.mode=full 与 full=true 等价', async () => {
    const s = makeServices();
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    const svc = makeSvc(s);

    await svc.runParsePhase(makeActor([]), 'run1', { mode: 'full' }, 'ds1');

    expect(s.snapshotService.listSnapshots).toHaveBeenCalledWith(
      expect.objectContaining({ parseStatus: undefined }),
    );
  });

  it('解析目标固定为 actor 级 dataset（results-<id>），不存在则创建', async () => {
    const s = makeServices();
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    s.datasetService.getDatasetByName.mockResolvedValue(null);
    s.datasetService.createDataset.mockResolvedValue({ id: 'ds-new' });
    const svc = makeSvc(s);

    await svc.runParsePhase(makeActor([]), 'run1', {}, 'ds-run');

    expect(s.datasetService.getDatasetByName).toHaveBeenCalledWith('results-site1');
    expect(s.datasetService.createDataset).toHaveBeenCalledWith({ name: 'results-site1', actorId: 'site1' });
  });

  it('已存在固定 dataset 时不创建', async () => {
    const s = makeServices();
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-exists' });
    const svc = makeSvc(s);

    await svc.runParsePhase(makeActor([]), 'run1', {}, 'ds-run');

    expect(s.datasetService.createDataset).not.toHaveBeenCalled();
  });

  it('游标分页：批满 100 后按 id 升序继续翻页，不满批即结束', async () => {
    const s = makeServices();
    const rows100 = Array.from({ length: 100 }, (_, i) => ({ id: `s${i}` }));
    const rows50 = Array.from({ length: 50 }, (_, i) => ({ id: `s${100 + i}` }));
    s.snapshotService.listSnapshots
      .mockResolvedValueOnce({ rows: rows100, total: 150 })
      .mockResolvedValueOnce({ rows: rows50, total: 150 });
    // list 返回的行只有 id，parseOne 走 getSnapshotContent → 抛错记 failed，不影响分页
    s.snapshotService.getSnapshotContent.mockRejectedValue(new Error('x'));
    const svc = makeSvc(s);

    await svc.runParsePhase(makeActor([]), 'run1', {}, 'ds1');

    expect(s.snapshotService.listSnapshots).toHaveBeenCalledTimes(2);
    expect(s.snapshotService.listSnapshots.mock.calls[1][0].cursor).toBe('s99');
  });
});

describe('runParsePhase — fields 抽取', () => {
  it('抽取成功：写固定 dataset + 状态 done + newItems=1', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow(),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-results' });
    s.datasetService.appendDatasetItem.mockResolvedValue({ id: 'item1' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds-run');

    expect(r).toMatchObject({ total: 1, done: 1, newItems: 1, duplicateItems: 0 });
    expect(s.datasetService.appendDatasetItem).toHaveBeenCalledWith(
      'ds-results',
      expect.objectContaining({
        title: '标题',
        _meta: expect.objectContaining({ url: 'https://x.com/detail/1', sha256: 'a'.repeat(64) }),
      }),
      'run1',
    );
    expect(s.snapshotService.updateParseStatus).toHaveBeenCalledWith(
      's1', 'done', expect.objectContaining({ datasetId: 'ds-results', datasetItemId: 'item1' }),
    );
  });

  it('幂等去重：append 返回 null → duplicateItems=1，状态仍 done', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow(),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-results' });
    s.datasetService.appendDatasetItem.mockResolvedValue(null);
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds-run');

    expect(r).toMatchObject({ total: 1, done: 1, newItems: 0, duplicateItems: 1 });
  });

  it('GBK 编码快照正确解码', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ charset: 'gbk' }),
      body: iconv.encode('<h1>中文标题</h1>', 'gbk'),
    });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-results' });
    s.datasetService.appendDatasetItem.mockResolvedValue({ id: 'item1' });
    const svc = makeSvc(s);

    await svc.runParsePhase(actor, 'run1', {}, 'ds-run');

    const item = s.datasetService.appendDatasetItem.mock.calls[0][1];
    expect(item.title).toBe('中文标题');
    expect(item._meta.charset).toBe('gbk');
  });

  it('抽取不到任何字段 → skipped（未抽取到任何字段）', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow(),
      body: Buffer.from('<div>无 h1</div>'),
    });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, skipped: 1 });
    expect(s.snapshotService.updateParseStatus).toHaveBeenCalledWith('s1', 'skipped', { parseError: '未抽取到任何字段' });
    expect(s.datasetService.appendDatasetItem).not.toHaveBeenCalled();
  });

  it('dataset 写入异常 → failed 隔离，不中断后续快照', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow(),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-results' });
    s.datasetService.appendDatasetItem.mockRejectedValue(new Error('disk full'));
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds-run');

    expect(r).toMatchObject({ total: 1, failed: 1 });
    expect(s.snapshotService.updateParseStatus).toHaveBeenCalledWith('s1', 'failed', { parseError: 'disk full' });
  });
});

describe('runParsePhase — list 规则回注', () => {
  it('列表页提取详情链接，域名过滤 + robots 后回注 frontier', async () => {
    const s = makeServices();
    const actor = makeActor(
      [{ urlPattern: 'list', type: 'list', itemLinkSelector: 'a[href]' }],
      { allowedDomains: ['x.com'] },
    );
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ url: 'https://x.com/list/1' }),
      body: Buffer.from(
        '<a href="/d/1">1</a><a href="https://other.com/x">外域</a><a href="https://x.com/d/2">2</a>',
      ),
    });
    s.frontierService.isAllowed.mockImplementation((u: string) => u.includes('x.com'));
    s.crawlService.filterByRobots.mockImplementation((urls: string[]) => Promise.resolve(urls));
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, done: 1, linksFound: 2 });
    expect(s.frontierService.enqueueUrls).toHaveBeenCalledWith('site1', [
      { url: 'https://x.com/d/1', referrer: 'https://x.com/list/1', depth: 1, category: '' },
      { url: 'https://x.com/d/2', referrer: 'https://x.com/list/1', depth: 1, category: '' },
    ]);
    // 列表页不写 dataset
    expect(s.datasetService.appendDatasetItem).not.toHaveBeenCalled();
    expect(s.snapshotService.updateParseStatus).toHaveBeenCalledWith('s1', 'done', expect.any(Object));
  });

  it('robots 过滤后的链接才回注', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'list', type: 'list', itemLinkSelector: 'a[href]' },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ url: 'https://x.com/list/1' }),
      body: Buffer.from('<a href="/d/1">1</a><a href="/d/2">2</a>'),
    });
    s.crawlService.filterByRobots.mockImplementation((urls: string[]) => Promise.resolve(urls.slice(0, 1)));
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r.linksFound).toBe(1);
    expect(s.frontierService.enqueueUrls).toHaveBeenCalledWith('site1', [
      { url: 'https://x.com/d/1', referrer: 'https://x.com/list/1', depth: 1, category: '' },
    ]);
  });

  it('非法链接（非 http 协议/解析失败）被忽略', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'list', type: 'list', itemLinkSelector: 'a[href]' },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ url: 'https://x.com/list/1' }),
      body: Buffer.from('<a href="javascript:void(0)">js</a><a href="tel:123">tel</a>'),
    });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r.linksFound).toBe(0);
    expect(s.frontierService.enqueueUrls).not.toHaveBeenCalled();
  });
});

describe('runParsePhase — 失败隔离', () => {
  it('快照文件缺失 → failed（快照文件缺失）', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockRejectedValue(new Error('SnapshotNotFound'));
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, failed: 1 });
    expect(s.snapshotService.updateParseStatus).toHaveBeenCalledWith('s1', 'failed', { parseError: '快照文件缺失' });
  });

  it('无匹配规则 → skipped（无匹配规则）', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ url: 'https://x.com/other/1' }),
      body: Buffer.from('<h1>标题</h1>'),
    });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, skipped: 1 });
    expect(s.snapshotService.updateParseStatus).toHaveBeenCalledWith('s1', 'skipped', { parseError: '无匹配规则' });
  });

  it('快照行不完整（getSnapshotContent 抛错）不中断批次', async () => {
    const s = makeServices();
    const actor = makeActor([
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }, { id: 's2' }], total: 2 });
    s.snapshotService.getSnapshotContent
      .mockRejectedValueOnce(new Error('missing'))
      .mockResolvedValueOnce({
        row: snapshotRow(),
        body: Buffer.from('<h1>标题</h1>'),
      });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-results' });
    s.datasetService.appendDatasetItem.mockResolvedValue({ id: 'item1' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds-run');

    expect(r).toMatchObject({ total: 2, done: 1, failed: 1, newItems: 1 });
  });
});

describe('runParsePhase — 多解析任务', () => {
  const FIELD_RULE = { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] };

  it('无解析任务 → 零统计，不扫描快照', async () => {
    const s = makeServices();
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(makeActorWithTasks([]), 'run1', {}, 'ds1');

    expect(r).toEqual(EMPTY_STATS);
    expect(s.snapshotService.listSnapshots).not.toHaveBeenCalled();
  });

  it('input.tasks 收窄：只跑指定任务，未知 id 跳过', async () => {
    const s = makeServices();
    const actor = makeActorWithTasks([
      { id: 'notice', name: '通知公告', rules: [FIELD_RULE] },
      { id: 'bid', name: '招投标', rules: [FIELD_RULE] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-notice' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', { tasks: ['notice', 'ghost'] }, 'ds1');

    expect(s.snapshotService.listSnapshots.mock.calls).toHaveLength(1);
    expect(s.snapshotService.listSnapshots.mock.calls[0][0].taskId).toBe('notice');
    expect(r).toEqual(EMPTY_STATS);
  });

  it('双任务各写独立 dataset：default → results-site1，bid → results-site1-bid', async () => {
    const s = makeServices();
    const actor = makeActorWithTasks([
      { id: 'default', name: '默认解析', rules: [FIELD_RULE] },
      { id: 'bid', name: '招投标', rules: [FIELD_RULE] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [], total: 0 });
    s.datasetService.getDatasetByName.mockImplementation((name: string) =>
      name === 'results-site1'
        ? Promise.resolve({ id: 'ds-results' })
        : name === 'results-site1-bid'
          ? Promise.resolve({ id: 'ds-bid' })
          : Promise.resolve(null),
    );
    const svc = makeSvc(s);

    await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    // 两个任务各扫描一次，各自 taskId
    expect(s.snapshotService.listSnapshots.mock.calls.map((c) => c[0].taskId)).toEqual(['default', 'bid']);
    // 第二个任务的 dataset 按 results-<crawlerId>-<taskId> 解析
    expect(s.datasetService.getDatasetByName).toHaveBeenCalledWith('results-site1-bid');
  });

  it('非 default 任务只写任务态，不镜像快照 parse_status 列', async () => {
    const s = makeServices();
    const actor = makeActorWithTasks([{ id: 'bid', name: '招投标', rules: [FIELD_RULE] }]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow(),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockImplementation((name: string) =>
      name === 'results-site1-bid' ? Promise.resolve({ id: 'ds-bid' }) : Promise.resolve(null),
    );
    s.datasetService.appendDatasetItem.mockResolvedValue({ id: 'item1' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds-run');

    expect(r).toMatchObject({ total: 1, done: 1, newItems: 1 });
    expect(s.snapshotService.upsertParseTaskState).toHaveBeenCalledWith(
      's1', 'bid', 'site1', 'done', expect.objectContaining({ datasetId: 'ds-bid', datasetItemId: 'item1' }),
    );
    expect(s.snapshotService.updateParseStatus).not.toHaveBeenCalled();
    // 写入任务 dataset 而非展示/run dataset
    expect(s.datasetService.appendDatasetItem).toHaveBeenCalledWith('ds-bid', expect.anything(), 'run1');
  });

  it('任务 urlPattern 过滤：URL 不匹配 → skipped（不匹配任务过滤）', async () => {
    const s = makeServices();
    const actor = makeActorWithTasks([
      { id: 'notice', name: '通知公告', urlPattern: 'notice', rules: [FIELD_RULE] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ url: 'https://x.com/other/1' }),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-notice' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, skipped: 1 });
    expect(s.snapshotService.upsertParseTaskState).toHaveBeenCalledWith(
      's1', 'notice', 'site1', 'skipped', { error: '不匹配任务过滤' },
    );
    expect(s.datasetService.appendDatasetItem).not.toHaveBeenCalled();
  });

  it('任务 categoryPatterns 过滤：分类前缀命中 → 正常抽取', async () => {
    const s = makeServices();
    const actor = makeActorWithTasks([
      { id: 'bid', name: '招投标', categoryPatterns: ['工程建设'], rules: [FIELD_RULE] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ category: '工程建设/招标公告' }),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockImplementation((name: string) =>
      name === 'results-site1-bid' ? Promise.resolve({ id: 'ds-bid' }) : Promise.resolve(null),
    );
    s.datasetService.appendDatasetItem.mockResolvedValue({ id: 'item1' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, done: 1, newItems: 1 });
  });

  it('任务 categoryPatterns 过滤：分类不匹配 → skipped', async () => {
    const s = makeServices();
    const actor = makeActorWithTasks([
      { id: 'bid', name: '招投标', categoryPatterns: ['工程建设'], rules: [FIELD_RULE] },
    ]);
    s.snapshotService.listSnapshots.mockResolvedValue({ rows: [{ id: 's1' }], total: 1 });
    s.snapshotService.getSnapshotContent.mockResolvedValue({
      row: snapshotRow({ category: '政府采购/招标公告' }),
      body: Buffer.from('<h1>标题</h1>'),
    });
    s.datasetService.getDatasetByName.mockResolvedValue({ id: 'ds-bid' });
    const svc = makeSvc(s);

    const r = await svc.runParsePhase(actor, 'run1', {}, 'ds1');

    expect(r).toMatchObject({ total: 1, skipped: 1 });
    expect(s.snapshotService.upsertParseTaskState).toHaveBeenCalledWith(
      's1', 'bid', 'site1', 'skipped', { error: '不匹配任务过滤' },
    );
  });
});
