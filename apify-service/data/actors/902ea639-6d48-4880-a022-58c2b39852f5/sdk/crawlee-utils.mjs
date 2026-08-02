/**
 * CrawleeUtils — 采集器公共工具层
 *
 * 从各执行器重复代码中抽取的共享函数，覆盖：
 *   - 编码检测与解码（GBK/GB2312 老政府站）
 *   - 正文净化（sanitizeBody / 数字实体还原 / 纯文本摘要）
 *   - 分页 URL 构建（suffix / param 两种模式）
 *   - 统计上报（crawl:summary / runCounter）
 *   - 增量采集状态（已采集 URL 集合，持久化到 actor 级 KV）
 *
 * 设计原则：
 *   - 纯函数（不触网、不读环境）与 IO 包装分离，便于 node:test 单测
 *   - 依赖仅用动态 import（iconv-lite），缺包自动回退 UTF-8
 */

import { ActorKit } from './actor-kit.mjs';

// ==================== 编码检测与解码 ====================

/**
 * 检测 HTML 字节流的字符集（纯函数，可单测）
 * 优先级：Content-Type header charset → HTML meta charset → utf-8
 * @param {Uint8Array|ArrayBuffer|Buffer} buffer
 * @param {string} contentType — Content-Type header 值（可为空）
 * @returns {string} 字符集名（小写，如 'utf-8' | 'gbk'）
 */
export function detectCharset(buffer, contentType) {
  const ct = String(contentType || '');
  const charsetMatch = ct.match(/charset\s*=\s*([^\s;]+)/i);
  if (charsetMatch) {
    const c = charsetMatch[1].toLowerCase().replace(/["']/g, '');
    return c !== 'utf-8' && c !== 'utf8' ? c : 'utf-8';
  }

  // 从 HTML meta 检测编码
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || []);
  const sample = bytes
    .slice(0, 2000)
    .toString('ascii')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const metaMatch = sample.match(/<meta[^>]*charset\s*=\s*["']?\s*([^"'>\s]+)/i);
  if (metaMatch) {
    const c = metaMatch[1].toLowerCase().replace(/["']/g, '');
    if (c !== 'utf-8' && c !== 'utf8') return c;
  }
  return 'utf-8';
}

/**
 * 按字符集解码字节流（非 UTF-8 时动态加载 iconv-lite，缺包回退 UTF-8 容错解码）
 * @param {Uint8Array|ArrayBuffer|Buffer} buffer
 * @param {string} charset
 * @returns {Promise<string>}
 */
export async function decodeBuffer(buffer, charset) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || []);
  const buf = Buffer.from(bytes);
  if (!charset || charset === 'utf-8' || charset === 'utf8') {
    return buf.toString('utf-8');
  }
  try {
    const iconv = await import('iconv-lite');
    return iconv.decode(buf, charset);
  } catch {
    // iconv-lite 不可用 → UTF-8 回退解码（中文 GBK 字节会乱码，但保证不崩溃）
    return buf.toString('utf-8');
  }
}

/**
 * 抓取页面 HTML 并正确解码（IO 包装）
 * @param {string} url
 * @param {Object} [options]
 * @param {Object} [options.headers] — 附加请求头（默认带浏览器 UA）
 * @param {number} [options.timeoutMs=30000] — 请求超时
 * @returns {Promise<{ html: string, charset: string, status: number }>}
 */
export async function fetchHtml(url, options = {}) {
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    ...(options.headers || {}),
  };
  const timeoutMs = options.timeoutMs ?? 30000;
  const resp = await fetch(url, {
    headers,
    redirect: 'follow',
    signal: options.signal || AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} — ${url}`);
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const charset = detectCharset(bytes, resp.headers.get('content-type') || '');
  const html = await decodeBuffer(bytes, charset);
  return { html, charset, status: resp.status };
}

// ==================== 正文净化 ====================

/**
 * 净化正文 HTML：解包指定标签、移除脚本样式、清 data-* 与 style 属性、去 Office 命名空间标签、压缩空白
 * @param {Function} $ — cheerio 实例
 * @param {Object} $container — 正文容器（cheerio 对象）
 * @param {Object} [options]
 * @param {string[]} [options.unwrap] — 需要解包的标签（如 ['span','strong']：保留文本仅去掉标签，不能 remove()）
 * @returns {string} 净化后的 HTML
 */
export function sanitizeBody($, $container, options = {}) {
  if (!$container || !$container.length) return '';

  const unwrap = options.unwrap || [];
  const $clone = $container.clone();

  if (unwrap.length) {
    $clone.find(unwrap.join(',')).each((_, el) => {
      $(el).replaceWith($(el).contents());
    });
  }

  $clone.find('style, script, link, meta, noscript, iframe').remove();

  $clone.find('*').each((_, el) => {
    if (!el.attribs) return;
    Object.keys(el.attribs).forEach((key) => {
      if (key.startsWith('data-') || key === 'style' || key === 'lang' || key === 'dir') {
        delete el.attribs[key];
      }
    });
  });

  let html = $clone.html()?.trim() || '';
  html = html
    .replace(/<\/?(\w+):\w+[^>]*>/g, '') // <o:p>, <w:xxx>
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ');
  return html;
}

/**
 * 解码数字实体。htmlparser2 序列化（.html()）会把非 ASCII 字符编码为 &#x...;（中文 一 → &#x4e00;）。
 * 数字实体只对应非 ASCII 字符，解码不会破坏 <>& 等 HTML 结构。
 * @param {string} str
 * @returns {string}
 */
export function decodeNumericEntities(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

/**
 * 取 HTML 的纯文本（cheerio text() 自动解码全部实体），压缩空白并截断（summary 用）
 * @param {Function} $ — cheerio 实例
 * @param {string} html
 * @param {number} [maxLen=200] — 截断长度；<=0 不截断
 * @returns {string}
 */
export function plainText($, html, maxLen = 200) {
  const text = ($('<div>').html(html).text() || '').replace(/\s+/g, ' ').trim();
  if (maxLen > 0 && text.length > maxLen) return text.substring(0, maxLen);
  return text;
}

// ==================== 分页 URL 构建 ====================

/**
 * 构建分页 URL（page <= 1 时返回原始 URL）
 * @param {string} baseUrl
 * @param {number} page
 * @param {Object} [options]
 * @param {'suffix'|'param'} [options.mode='suffix']
 *   - suffix: /path/name.shtml → /path/name_2.shtml（第 N 页文件名加 _N）
 *   - param:  /path/list.html?x=1 → /path/list.html?x=1&page=2（追加查询参数）
 * @param {string} [options.paramName='page']
 * @returns {string}
 */
export function buildPageUrl(baseUrl, page, options = {}) {
  if (page <= 1) return baseUrl;
  const { mode = 'suffix', paramName = 'page' } = options;

  if (mode === 'param') {
    const separator = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${separator}${paramName}=${page}`;
  }

  // suffix：匹配文件名前的路径，如 /lst/ggzyjy/xbqxzwgk_right.shtml
  const match = baseUrl.match(/^(.*\/)([^/]+?)(\.\w+)$/);
  if (match) {
    return `${match[1]}${match[2]}_${page}${match[3]}`;
  }

  // 无法按文件名拼接（无扩展名）→ 回退查询参数
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}${paramName}=${page}`;
}

// ==================== 统计上报 ====================

/** 保存采集统计到 KV（key: crawl:summary），失败时告警 */
export async function saveCrawlSummary(summary) {
  const ok = await ActorKit.setValue('crawl:summary', JSON.stringify(summary || {}, null, 2));
  if (!ok) ActorKit.log.warn('保存采集统计失败 (crawl:summary)');
  return ok;
}

/** 运行计数 +1（跨运行保持，依赖 actor 级 KV），返回新值 */
export async function bumpRunCounter() {
  const { value, update } = await ActorKit.useState('runCounter', 0);
  const next = (value || 0) + 1;
  await update(next);
  return next;
}

// ==================== 增量采集状态 ====================

/**
 * 已采集 URL 集合（纯内存实现，可单测）
 * - Set 按插入序排列，超 maxEntries 时移除最旧项
 * @param {string[]} [initialUrls]
 * @param {Object} [options]
 * @param {number} [options.maxEntries=20000]
 * @returns {{ size: Function, has: Function, add: Function, filter: Function, toArray: Function }}
 */
export function createIncrementalSet(initialUrls = [], options = {}) {
  const { maxEntries = 20000 } = options;
  const set = new Set(initialUrls.filter(Boolean));
  return {
    size: () => set.size,
    has: (url) => set.has(url),
    add: (url) => {
      if (!url || set.has(url)) return false;
      set.add(url);
      while (set.size > maxEntries) {
        const oldest = set.values().next().value;
        if (oldest === undefined) break;
        set.delete(oldest);
      }
      return true;
    },
    filter: (urls) => (urls || []).filter((u) => !set.has(u)),
    toArray: () => [...set],
  };
}

/**
 * 增量采集状态（内存 Set + 惰性持久化到 actor 级 KV）
 * - 列表页用 filter() 过滤已采集项，详情页成功后 add()
 * - flush() 才落 KV；进程崩溃会丢当次新增（下次运行重扫，站点幂等可接受）
 *
 * @param {string} key — KV state key（如 'crawled:urls'）
 * @param {Object} [options]
 * @param {boolean} [options.enabled=true] — false 时全部视为未采集（增量开关）
 * @param {number} [options.maxEntries=20000]
 * @returns {Promise<{ has: Function, add: Function, filter: Function, flush: Function, size: Function }>}
 */
export async function createIncrementalState(key, options = {}) {
  const { enabled = true } = options;
  const { value, update } = await ActorKit.useState(key, []);
  const inner = createIncrementalSet(Array.isArray(value) ? value : [], options);
  let dirty = false;

  return {
    size: inner.size,
    has: (url) => (enabled ? inner.has(url) : false),
    add: (url) => {
      if (inner.add(url)) dirty = true;
    },
    filter: (urls) => (enabled ? inner.filter(urls) : urls || []),
    flush: async () => {
      if (!enabled || !dirty) return;
      dirty = false;
      await update(inner.toArray());
    },
  };
}
