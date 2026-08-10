/**
 * 附件识别与下载服务单元测试
 *
 * 覆盖：scanHtmlForAttachments（正则匹配/相对链接/去重/上限）、filenameFromUrl、
 * recordAttachments 幂等、list 筛选搜索、下载链路（真实 fetch 到本地 HTTP 服务）。
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { createServer, Server } from 'node:http';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanHtmlForAttachments, filenameFromUrl } from './attachment-scan';
import { AttachmentService } from './attachment.service';
import * as schema from '../database/schema';

const ATTACHMENT_TABLE_SQL = `CREATE TABLE apify_attachment (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', snapshot_id TEXT NOT NULL DEFAULT '', dataset_item_id TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', stored_path TEXT DEFAULT '', sha256 TEXT DEFAULT '', size INTEGER NOT NULL DEFAULT 0, mime_type TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', error TEXT DEFAULT '', downloaded_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`;
const ATTACHMENT_INDEX_SQL = `CREATE UNIQUE INDEX uq_apify_attachment_crawler_snapshot_url ON apify_attachment (crawler_id, snapshot_id, url)`;

const RULES = [
  '\\.(pdf|doc|docx|xls|xlsx|ppt|pptx|wps|et|dps|ofd|zip|rar|7z)([?#]|$)',
  '/(upload|attach|file|down|download|files?|uploads?)/',
];

describe('scanHtmlForAttachments — 附件链接识别', () => {
  const page = 'https://ggzy.gov.cn/tender/2024/001.html';

  it('扩展名命中（含相对链接解析与大小写）', () => {
    const html = `
      <a href="附件.pdf">招标文件</a>
      <a href="../files/2024/公告.DOCX">附件2</a>
      <a href="https://cdn.ggzy.gov.cn/a.zip">打包</a>
      <a href="/page/2">下一页</a>
      <a href="#anchor">锚点</a>
    `;
    const found = scanHtmlForAttachments(html, page, RULES);
    // new URL().href 会百分比编码中文（规范化 URL 存储，浏览器可正常显示）
    expect(found.map((f) => f.url)).toEqual([
      'https://ggzy.gov.cn/tender/2024/%E9%99%84%E4%BB%B6.pdf',
      'https://ggzy.gov.cn/tender/files/2024/%E5%85%AC%E5%91%8A.DOCX',
      'https://cdn.ggzy.gov.cn/a.zip',
    ]);
    expect(found.map((f) => f.name)).toEqual(['附件.pdf', '公告.DOCX', 'a.zip']);
  });

  it('上传路径规则命中', () => {
    const html = '<a href="/upload/file/123">下载</a><a href="/list/1">列表</a>';
    expect(scanHtmlForAttachments(html, page, RULES).map((f) => f.url)).toEqual([
      'https://ggzy.gov.cn/upload/file/123',
    ]);
  });

  it('同页 URL 去重（重复 href 只记一次）', () => {
    const html = '<a href="a.pdf"></a><a href="a.pdf"></a><a href="b.pdf"></a>';
    expect(scanHtmlForAttachments(html, page, RULES)).toHaveLength(2);
  });

  it('忽略 javascript/mailto/协议外链接', () => {
    const html = '<a href="javascript:void(0)"></a><a href="mailto:x@y.cn"></a><a href="ftp://x/a.pdf"></a>';
    expect(scanHtmlForAttachments(html, page, RULES)).toHaveLength(0);
  });

  it('空规则 / 非法正则 / 无命中返回空', () => {
    expect(scanHtmlForAttachments('<a href="a.pdf">x</a>', page, [])).toEqual([]);
    expect(scanHtmlForAttachments('<a href="a.pdf">x</a>', page, ['[broken'])).toEqual([]);
    expect(scanHtmlForAttachments('<a href="a.html">x</a>', page, RULES)).toEqual([]);
  });

  it('每页上限 20', () => {
    const html = Array.from({ length: 30 }, (_, i) => `<a href="f${i}.pdf"></a>`).join('');
    expect(scanHtmlForAttachments(html, page, RULES)).toHaveLength(20);
  });

  it('filenameFromUrl 解码并兜底', () => {
    expect(filenameFromUrl('https://x.gov.cn/upload/%E5%85%AC%E5%91%8A.pdf')).toBe('公告.pdf');
    expect(filenameFromUrl('https://x.gov.cn/upload/')).toBe('upload');
    expect(filenameFromUrl('not-a-url')).toBe('attachment');
  });
});

describe('AttachmentService — 索引与下载', () => {
  let client: ReturnType<typeof createClient>;
  let svc: AttachmentService;
  let httpServer: Server;
  let baseUrl: string;
  const dataDir = mkdtempSync(join(tmpdir(), 'att-test-'));

  beforeAll(async () => {
    // 本地 HTTP 源站：/ok.pdf 正常附件、/big.pdf 超限、/404.pdf 不存在
    httpServer = createServer((req, res) => {
      if (req.url === '/ok.pdf') {
        res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': '11' });
        res.end('hello world');
      } else if (req.url === '/big.pdf') {
        res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': String(201 * 1024 * 1024) });
        res.end('');
      } else {
        res.writeHead(404);
        res.end('not found');
      }
    });
    await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', r));
    const addr = httpServer.address() as any;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise((r) => httpServer.close(r));
  });

  beforeEach(async () => {
    client = createClient({ url: ':memory:' });
    await client.execute(ATTACHMENT_TABLE_SQL);
    await client.execute(ATTACHMENT_INDEX_SQL);
    const db = drizzle(client, { schema });
    const fakeDb = { getDb: async () => db } as any;
    process.env.APIFY_ATTACHMENT_DIR = dataDir;
    svc = new AttachmentService(fakeDb);
  });

  const found = (url: string, name: string) => [{ url, name }];

  it('recordAttachments 幂等（同 crawler+snapshot+url 只记一次）', async () => {
    await svc.recordAttachments({
      crawlerId: 'c1', snapshotId: 's1', datasetItemId: 'i1', sourceUrl: 'https://x.gov.cn/1.html',
      found: found('https://x.gov.cn/a.pdf', 'a.pdf'),
    });
    await svc.recordAttachments({
      crawlerId: 'c1', snapshotId: 's1', datasetItemId: 'i1', sourceUrl: 'https://x.gov.cn/1.html',
      found: found('https://x.gov.cn/a.pdf', 'a.pdf'),
    });
    const list = await svc.list('c1');
    expect(list.total).toBe(1);
  });

  it('list 支持状态筛选与关键字搜索', async () => {
    await svc.recordAttachments({
      crawlerId: 'c1', snapshotId: 's1', datasetItemId: 'i1', sourceUrl: 'https://x.gov.cn/1.html',
      found: [found('https://x.gov.cn/招标文件.pdf', '招标文件.pdf')[0], found('https://x.gov.cn/b.pdf', 'b.pdf')[0]],
    });
    expect((await svc.list('c1', { status: 'pending' })).total).toBe(2);
    expect((await svc.list('c1', { status: 'done' })).total).toBe(0);
    expect((await svc.list('c1', { search: '招标' })).total).toBe(1);
  });

  it('下载成功：文件落盘 + 状态 done + stored_path 可解析', async () => {
    await svc.recordAttachments({
      crawlerId: 'c1', snapshotId: 's1', datasetItemId: 'i1', sourceUrl: `${baseUrl}/1.html`,
      found: found(`${baseUrl}/ok.pdf`, 'ok.pdf'),
    });
    const stats = await svc.downloadPending('c1');
    expect(stats).toEqual({ downloaded: 1, failed: 0, skipped: 0 });
    const [att] = (await svc.list('c1')).items;
    expect(att.status).toBe('done');
    expect(att.size).toBe(11);
    expect(att.mimeType).toBe('application/pdf');
    const abs = await svc.resolveStoredPath('c1', att.storedPath);
    expect(existsSync(abs)).toBe(true);
    expect(readFileSync(abs, 'utf-8')).toBe('hello world');
    // 幂等：二次触发无 pending 可下
    expect(await svc.downloadPending('c1')).toEqual({ downloaded: 0, failed: 0, skipped: 0 });
  });

  it('下载失败（404/超限）标记 failed 并记录错误', async () => {
    await svc.recordAttachments({
      crawlerId: 'c1', snapshotId: 's1', datasetItemId: 'i1', sourceUrl: `${baseUrl}/1.html`,
      found: [found(`${baseUrl}/404.pdf`, '404.pdf')[0], found(`${baseUrl}/big.pdf`, 'big.pdf')[0]],
    });
    const stats = await svc.downloadPending('c1');
    expect(stats.downloaded).toBe(0);
    expect(stats.failed).toBe(2);
    const items = (await svc.list('c1')).items;
    expect(items.every((i: any) => i.status === 'failed')).toBe(true);
    expect(items.some((i: any) => i.error.includes('404'))).toBe(true);
    expect(items.some((i: any) => i.error.includes('过大'))).toBe(true);
  });

  it('下载进行中时二次触发直接跳过', async () => {
    await svc.recordAttachments({
      crawlerId: 'c1', snapshotId: 's1', datasetItemId: 'i1', sourceUrl: `${baseUrl}/1.html`,
      found: found(`${baseUrl}/ok.pdf`, 'ok.pdf'),
    });
    // 模拟 inflight：先手动占用
    (svc as any).inflight.add('c1');
    const stats = await svc.downloadPending('c1');
    expect(stats).toEqual({ downloaded: 0, failed: 0, skipped: 0 });
    (svc as any).inflight.delete('c1');
  });
});
