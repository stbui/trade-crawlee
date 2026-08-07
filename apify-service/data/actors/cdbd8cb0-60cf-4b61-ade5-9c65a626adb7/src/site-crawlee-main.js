/**
 * 由系统生成的整站采集脚本（mode: site）— 模块 A 爬虫
 * 只负责：抓取 → 完整 HTML 快照落盘 → 链接发现（不提取任何业务数据）
 * 用 HttpCrawler 拿原始响应字节（CheerioCrawler 的 body 是 utf-8 解码文本，
 * GBK/GB2312 站点会乱码，且拿不到原始字节），链接提取用 cheerio 独立解析。
 * 修改请在 Actor 配置中操作
 */
import { Actor, log } from 'apify';
import { HttpCrawler, ProxyConfiguration } from 'crawlee';
import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** 按 charset 解码 Buffer；非 UTF-8（GBK/GB2312/Big5 等）用 iconv-lite，失败回退 utf-8 */
let iconv = null;
async function decodeBody(buf, charset) {
  const enc = (charset || 'utf-8').toLowerCase().replace(/["']/g, '');
  if (enc === '' || enc === 'utf-8' || enc === 'utf8') return buf.toString('utf-8');
  try {
    if (!iconv) iconv = await import('iconv-lite');
    return iconv.decode(buf, enc);
  } catch {
    return buf.toString('utf-8');
  }
}

await Actor.init();

const CONFIG = {
  "maxConcurrency": 5,
  "perHostDelayMs": 800,
  "maxPagesPerRun": 20000,
  "maxRetries": 3,
  "proxyUrls": []
};
const BATCH_FILE = process.env.ACTOR_SITE_BATCH || '';
const SNAPSHOT_ROOT = process.env.ACTOR_SNAPSHOT_DIR || '';
const MANIFEST_FILE = process.env.ACTOR_MANIFEST || join(SNAPSHOT_ROOT, 'manifest.jsonl');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function sha256hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/** 私网地址检测（SSRF 防护；hostname 字面判断，DNS rebinding 场景由宿主导入白名单兜底） */
function isPrivateHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
    const m = host.match(/^(d{1,3}).(d{1,3}).(d{1,3}).(d{1,3})$/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      if (a === 10) return true;
      if (a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
    }
    if (host === '::1' || host === '::') return true;
  } catch { /* 非法 URL 不拦截（crawlee 会自行失败） */ }
  return false;
}

/** 响应头精简（去敏感 + 截断） */
function sanitizeHeaders(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const key = String(k).toLowerCase();
    if (['set-cookie', 'content-length', 'content-encoding'].includes(key)) continue;
    out[key] = String(v).slice(0, 500);
  }
  return out;
}

/** 追加 manifest 行（同步写，单进程内无竞态） */
function writeManifest(entry) {
  fs.appendFileSync(MANIFEST_FILE, JSON.stringify(entry) + '\n');
}

await Actor.main(async () => {
  const batch = JSON.parse(fs.readFileSync(BATCH_FILE, 'utf-8'));
  const queue = await Actor.openRequestQueue();
  await queue.addRequests(
    batch.map((u) => ({
      url: u.url,
      uniqueKey: u.url,
      headers: { 'user-agent': USER_AGENT },
    })),
  );
  log.info(`整站采集批次启动: ${batch.length} 条 URL`);

  // per-host 限速：crawlee 的 sameDomainDelaySecs 在批量同域请求时会因 reclaim
  // 竞态导致队列被误判为空而提前 shutdown，这里在 handler 内自行控制（更可靠）
  const hostLastRequest = new Map();
  async function enforcePerHostDelay(url) {
    try {
      const host = new URL(url).hostname;
      const last = hostLastRequest.get(host) || 0;
      const wait = CONFIG.perHostDelayMs - (Date.now() - last);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      hostLastRequest.set(host, Date.now());
    } catch { /* 非法 URL 不延迟 */ }
  }

  const crawler = new HttpCrawler({
    requestQueue: queue,
    maxRequestsPerCrawl: CONFIG.maxPagesPerRun,
    maxConcurrency: CONFIG.maxConcurrency,
    maxRequestRetries: CONFIG.maxRetries,
    requestHandlerTimeoutSecs: 60,
    ...(CONFIG.proxyUrls.length > 0
      ? { proxyConfiguration: new ProxyConfiguration({ proxyUrls: CONFIG.proxyUrls }) }
      : {}),
    async requestHandler({ request, response, body, contentType }) {
      await enforcePerHostDelay(request.url);
      // 私网拦截（SSRF 防护，site.allowPrivateIp=true 可关闭）
      if (!CONFIG.allowPrivateIp && isPrivateHost(request.url)) {
        writeManifest({ url: request.url, failed: true, error: '私网地址拦截（SSRF）' });
        return;
      }
      try {
        // body 为 Buffer：crawlee 已按响应 charset 解码（GBK 等已转 utf-8），
        // contentType.encoding 即 body 的实际编码——快照元数据的 charset 以此为准，
        // 离线解析层按该编码解码，保证 GBK/GB2312 站点不乱码。
        const headers = sanitizeHeaders(response.headers || {});
        const charset = (contentType && contentType.encoding) || 'utf8';

        // 链接发现（仅遍历用途，不提取数据）— 按实际 charset 解码，避免 GBK 页乱码链接
        const links = [];
        try {
          const html = await decodeBody(body, charset);
          const $ = cheerio.load(html);
          // 用重定向后的最终 URL 作为相对链接解析基准（M2）
          const baseUrl = response.url || request.url;
          $('a[href]').each((_, el) => {
            const href = $(el).attr('href');
            if (!href) return;
            try {
              const u = new URL(href, baseUrl);
              if (['http:', 'https:'].includes(u.protocol)) links.push(u.href);
            } catch { /* 忽略非法链接 */ }
          });
        } catch { /* HTML 解析失败不影响快照落盘 */ }

        // 快照落盘：<yyyy>/<mm>/<sha[0:2]>/<sha>.html.gz（原子写：tmp + rename）
        const sha = sha256hex(body);
        const gz = gzipSync(body, { level: 6 });
        const ts = new Date().toISOString();
        const rel = `${ts.slice(0, 4)}/${ts.slice(5, 7)}/${sha.slice(0, 2)}/${sha}.html.gz`;
        const abs = join(SNAPSHOT_ROOT, rel);
        fs.mkdirSync(join(SNAPSHOT_ROOT, ts.slice(0, 4), ts.slice(5, 7), sha.slice(0, 2)), { recursive: true });
        const tmp = abs + '.tmp';
        fs.writeFileSync(tmp, gz);
        fs.renameSync(tmp, abs);

        writeManifest({
          url: request.url,
          finalUrl: response.url || request.url,
          statusCode: response.statusCode || 0,
          mimeType: String(headers['content-type'] || '').split(';')[0].trim(),
          charset,
          sha256: sha,
          size: body.length,
          gzSize: gz.length,
          storedPath: rel,
          headers,
          links,
          failed: false,
        });
      } catch (err) {
        log.error(`快照写入失败: ${request.url} — ${err?.message || err}`);
      }
    },
    async failedRequestHandler({ request }) {
      writeManifest({
        url: request.url,
        failed: true,
        error: (request.errorMessages || []).join('; ').slice(0, 500) || '抓取失败',
      });
    },
  });

  await crawler.run();
  log.info('整站采集批次完成');
});
