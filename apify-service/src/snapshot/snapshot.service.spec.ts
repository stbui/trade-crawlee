/**
 * 快照存储服务（模块 A 产出 / 模块 B 消费）单元测试
 *
 * 覆盖：lcsDiff 行级 diff、路径越权防护、saveSnapshot 去重与原子写盘、
 * 保留策略清理（版本超限 / 超期）。
 * DB 交互通过链式 fake drizzle 模拟；写盘验证用真实临时目录。
 */

import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { SnapshotService, lcsDiff, SnapshotInput } from './snapshot.service';

const ORIG_SNAPSHOT_DIR = process.env.APIFY_SNAPSHOT_DIR;

/** 链式 fake drizzle：select/insert/delete 调用链，execute 按序返回预设值 */
function fakeDrizzle(executeSeq: unknown[]) {
  const execute = jest.fn();
  executeSeq.forEach((v, i) => execute.mockResolvedValueOnce(v));
  const limit = jest.fn(() => ({ execute }));
  const orderBy = jest.fn(() => ({ execute }));
  const where = jest.fn(() => ({ limit, orderBy, execute }));
  const from = jest.fn(() => ({ where, orderBy }));
  const select = jest.fn(() => ({ from }));
  const values = jest.fn((_v: any) => ({ execute }));
  const insert = jest.fn(() => ({ values }));
  const del = jest.fn(() => ({ where })); // delete(table).where().execute()（无 from）
  return {
    db: { getDb: jest.fn().mockResolvedValue({ select, insert, delete: del, from }) },
    select, where, limit, execute, insert, values, del, from, orderBy,
  };
}

describe('lcsDiff — 行级 diff', () => {
  it('完全相同 → 空 diff', () => {
    expect(lcsDiff(['a', 'b'], ['a', 'b'])).toEqual({ removed: [], added: [] });
  });

  it('完全不同 → 全部删除 + 全部新增', () => {
    expect(lcsDiff(['a'], ['b'])).toEqual({ removed: ['a'], added: ['b'] });
  });

  it('纯插入', () => {
    expect(lcsDiff(['a', 'b'], ['a', 'x', 'b'])).toEqual({ removed: [], added: ['x'] });
  });

  it('纯删除', () => {
    expect(lcsDiff(['a', 'x', 'b'], ['a', 'b'])).toEqual({ removed: ['x'], added: [] });
  });

  it('混合增删且保持文档顺序', () => {
    expect(lcsDiff(['a', 'b', 'c'], ['a', 'x', 'c', 'y']))
      .toEqual({ removed: ['b'], added: ['x', 'y'] });
  });

  it('多行删除顺序还原', () => {
    expect(lcsDiff(['1', '2', '3'], ['3'])).toEqual({ removed: ['1', '2'], added: [] });
  });

  it('空输入', () => {
    expect(lcsDiff([], ['a'])).toEqual({ removed: [], added: ['a'] });
    expect(lcsDiff(['a'], [])).toEqual({ removed: ['a'], added: [] });
  });

  it('输出保护：每类最多 300 行', () => {
    const a = Array.from({ length: 400 }, (_, i) => `a${i}`);
    const b = Array.from({ length: 400 }, (_, i) => `b${i}`);
    const r = lcsDiff(a, b);
    expect(r.removed).toHaveLength(300);
    expect(r.added).toHaveLength(300);
  });
});

describe('SnapshotService — 路径防护', () => {
  let svc: SnapshotService;
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'snap-test-'));
    process.env.APIFY_SNAPSHOT_DIR = dir;
    svc = new SnapshotService({} as any);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    process.env.APIFY_SNAPSHOT_DIR = ORIG_SNAPSHOT_DIR;
  });

  it('合法相对路径解析到仓库根内', async () => {
    const abs = await svc.resolveStoredPath('site1', '2026/08/aa/abc.html.gz');
    expect(abs).toBe(join(dir, 'site1', '2026/08/aa/abc.html.gz'));
  });

  it('越权路径（../ 逃逸仓库根）抛错', async () => {
    await expect(svc.resolveStoredPath('site1', '../outside.html.gz')).rejects.toThrow('快照路径越权');
    await expect(svc.resolveStoredPath('site1', '../../etc/passwd')).rejects.toThrow('快照路径越权');
  });
});

describe('SnapshotService — saveSnapshot', () => {
  let svc: SnapshotService;
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'snap-test-'));
    process.env.APIFY_SNAPSHOT_DIR = dir;
    svc = new SnapshotService({} as any);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    process.env.APIFY_SNAPSHOT_DIR = ORIG_SNAPSHOT_DIR;
  });

  const input: SnapshotInput = {
    siteId: 'site1',
    urlId: 'url1',
    url: 'https://x.com/detail/1',
    finalUrl: 'https://x.com/detail/1',
    statusCode: 200,
    mimeType: 'text/html',
    charset: 'utf-8',
    body: Buffer.from('<h1>标题</h1>'),
  };

  it('同 sha256 已存在 → 复用快照，不写盘不建索引', async () => {
    const f = fakeDrizzle([[{ id: 'dup1' }]]);
    svc = new SnapshotService(f.db as any);

    const r = await svc.saveSnapshot(input);

    expect(r).toEqual({ existing: true, snapshotId: 'dup1' });
    expect(f.insert).not.toHaveBeenCalled();
    // 磁盘无新文件
    const files: string[] = [];
    const walk = (d: string) => {
      const { readdirSync } = require('node:fs');
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk(dir);
    expect(files).toEqual([]);
  });

  it('新内容：原子写盘 + 索引（sha256/版本号/parse_status）', async () => {
    const sha = createHash('sha256').update(input.body).digest('hex');
    const f = fakeDrizzle([[], [{ c: 1 }], undefined]);
    svc = new SnapshotService(f.db as any);

    const r = await svc.saveSnapshot(input);

    expect(r.existing).toBe(false);
    expect(r.snapshotId).toBeTruthy();

    // 索引行字段
    const values = f.values.mock.calls[0][0] as Record<string, any>;
    expect(values).toMatchObject({
      site_id: 'site1',
      url_id: 'url1',
      url: 'https://x.com/detail/1',
      sha256: sha,
      version: 2, // 已有 1 版 + 1
      parse_status: 'pending',
    });
    expect(values.stored_path.endsWith('.html.gz')).toBe(true);

    // 磁盘文件存在且 gzip 解压后与原始 body 一致
    const abs = join(dir, 'site1', values.stored_path);
    expect(gunzipSync(readFileSync(abs))).toEqual(input.body);
  });
});

describe('SnapshotService — cleanupByPolicy 保留策略', () => {
  const base = {
    site_id: 'site1',
    url_id: 'url1',
    url: 'https://x.com/detail/1',
    stored_path: '2026/08/aa/x.html.gz',
    status_code: 200,
    mime_type: 'text/html',
    charset: 'utf-8',
    sha256: 'aa',
    size: 10,
    gz_size: 10,
    response_headers: '{}',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };

  const row = (id: string, version: number, fetchedAt: string, urlId = 'url1') => ({
    ...base, id, version, fetched_at: fetchedAt, url_id: urlId,
  });

  const NOW = '2026-08-05T00:00:00.000Z';

  it('每 URL 仅保留最新 N 版，删除更旧版本', async () => {
    const rows = [
      row('v1', 1, '2026-01-01T00:00:00.000Z'),
      row('v2', 2, '2026-02-01T00:00:00.000Z'),
      row('v3', 3, '2026-03-01T00:00:00.000Z'),
    ];
    const f = fakeDrizzle([rows]);
    const svc = new SnapshotService(f.db as any);
    jest.spyOn(Date, 'now').mockReturnValue(new Date(NOW).getTime());

    const r = await svc.cleanupByPolicy('site1', { keepVersionsPerUrl: 2, maxAgeDays: 9999 });

    expect(r.deletedRows).toBe(1);
    // deletedFiles 为尝试删除文件数（文件不存在时 unlink 失败但仍计数）
    expect(r.deletedFiles).toBe(1);
    // 删除的是 version 1（最旧）：1 次查询 + parse_state 清理 + 快照行删除
    expect(f.del).toHaveBeenCalledTimes(2);
    expect(f.where).toHaveBeenCalledTimes(3);
    jest.restoreAllMocks();
  });

  it('超过保留期限的快照被删除', async () => {
    const rows = [
      row('old', 1, '2026-01-01T00:00:00.000Z'),
      row('new', 2, '2026-07-10T00:00:00.000Z'),
    ];
    const f = fakeDrizzle([rows]);
    const svc = new SnapshotService(f.db as any);
    jest.spyOn(Date, 'now').mockReturnValue(new Date(NOW).getTime());

    const r = await svc.cleanupByPolicy('site1', { keepVersionsPerUrl: 10, maxAgeDays: 30 });

    // cutoff = 2026-07-06；old（1 月）超期删除，new（7 月 10 日）在期内保留
    expect(r.deletedRows).toBe(1);
    jest.restoreAllMocks();
  });

  it('版本超限与超期交集不重复计数', async () => {
    const rows = [
      row('v1', 1, '2026-07-20T00:00:00.000Z'),
      row('v2', 2, '2026-07-21T00:00:00.000Z'),
      row('v3', 3, '2026-07-22T00:00:00.000Z'),
    ];
    const f = fakeDrizzle([rows]);
    const svc = new SnapshotService(f.db as any);
    jest.spyOn(Date, 'now').mockReturnValue(new Date(NOW).getTime());

    // 三行均在保留期内，keep=2 → 仅 v1 因版本超限删除
    const r = await svc.cleanupByPolicy('site1', { keepVersionsPerUrl: 2, maxAgeDays: 30 });

    expect(r.deletedRows).toBe(1);
    jest.restoreAllMocks();
  });
});
