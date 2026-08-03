import { Actor, Dataset, log } from 'apify';
/**
 * 通用网站采集器 — Crawlee CheerioCrawler 配置驱动版
 *
 * 适用于「列表页 + 详情页」结构的政府网站（TRS 系统为典型形态），
 * 默认配置对应 武汉市财政局—信息公开·数据统计。
 *
 * 使用方式：
 * 1. 修改下方 SITE_CONFIG（名称/URL/分页规则/选择器）即可适配不同网站
 * 2. 或在 Actor 输入中传入 config 字段覆盖默认配置（无需改代码）
 *
 * 特性：
 * - 路由: default handler 按 URL 特征分流（宿主队列不持久化 userData/label）：
 *   列表页 → 详情链接入队 / 其余 → 提取元数据与正文
 * - 队列、数据集、日志全部走宿主 API（queue_run_<runId> / run 数据集 / apify_run_log）
 * - 自动去重、重试、并发控制、会话池 + 增量采集（已采集 URL 持久化到 actor 级 KV）
 *
 * 默认站点结构（TRS 政府站典型形态）:
 *   - 列表页: <ul class="info-list"><li><a href="...">标题</a><span>2026-07-24</span></li></ul>
 *   - 分页: 第 1 页 = 栏目根，第 N 页 = index_{N-1}.html（TRS createPageHTML）
 *   - 详情页: meta ArticleTitle/PubDate/ContentSource + #article-box 内 .trs_editor_view 正文
 */
import {
  sanitizeBody, decodeNumericEntities, plainText, buildPageUrl,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from './utils.mjs';

import { CheerioCrawler, createCheerioRouter } from 'crawlee';

// ================================================================
// 网站配置 — 修改此处即可适配不同网站（也可经 input.config 覆盖）
// ================================================================
const SITE_CONFIG = {
  name: '武汉市财政局-数据统计',
  baseUrl: 'https://czj.wuhan.gov.cn',

  /** 列表栏目路径（不含尾斜杠） */
  listPath: '/FBJD/XXGKML/SJTJ',

  /** 分页规则，支持三种模式：
   *  - trs:     第 1 页 = <listPath>/，第 N 页 = <listPath>/index_{N-1}.html（TRS createPageHTML）
   *  - suffix:  文件名拼接 _N 后缀，如 xxx.shtml → xxx_2.shtml
   *  - param:   查询参数 ?page=N
   */
  pagination: { type: 'trs' },

  /** 列表页条目提取 */
  listPage: {
    /** 列表页 URL 特征正则（字符串形式）。缺省按 listPath + 分页类型自动派生 */
    urlPattern: null,
    items: {
      container: 'ul.info-list li',            // 条目容器选择器
      link: { selector: 'a', attr: 'href' },   // 详情链接提取
    },
  },

  /** 详情页字段提取（每字段按配置自上而下取第一个非空值） */
  detailPage: {
    title: [
      { selector: 'meta[name="ArticleTitle"]', attr: 'content' },
      { selector: 'h2', attr: 'text' },
      { selector: 'title', attr: 'text' },
    ],
    time: [
      { selector: 'meta[name="PubDate"]', attr: 'content' },
    ],
    source: [
      { selector: 'meta[name="ContentSource"]', attr: 'content' },
    ],
    content: [
      // type: 'html' | 'text'；removeSelectors 为正文内需剔除的干扰元素
      { selector: '#article-box .trs_editor_view', type: 'html' },
      { selector: '#article-box', type: 'html' },
    ],
    /** 正文净化时解包的标签（sanitizeBody 内置移除 script/style 等） */
    unwrap: ['span', 'strong'],
  },
};

// ================================================================
// 通用解析工具
// ================================================================

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 列表页 URL 特征正则（配置优先，缺省按 listPath + 分页类型派生） */
function listUrlPattern(cfg) {
  if (cfg.listPage.urlPattern) return new RegExp(cfg.listPage.urlPattern);
  const base = escapeRegExp(cfg.baseUrl.replace(/\/$/, '')) + escapeRegExp(cfg.listPath.replace(/\/$/, ''));
  return cfg.pagination.type === 'trs'
    ? new RegExp(`^${base}/(index_\\d+\\.html)?$`)
    : new RegExp(`^${base}(_\\d+)?\\.\\w+$`);
}

/** 构建列表页 URL（page <= 1 时返回首页；TRS 首页为栏目根 + /） */
function buildListUrl(cfg, page) {
  const base = cfg.baseUrl.replace(/\/$/, '');
  const path = cfg.listPath.replace(/\/$/, '');
  if (page <= 1) {
    return cfg.pagination.type === 'trs' ? `${base}${path}/` : `${base}${path}`;
  }
  switch (cfg.pagination.type) {
    case 'trs':
      return `${base}${path}/index_${page - 1}.html`;
    case 'param':
      return buildPageUrl(`${base}${path}`, page, { mode: 'param' });
    case 'suffix':
    default:
      return buildPageUrl(`${base}${path}`, page);
  }
}

/** 安全获取元素属性或文本（attr: 'text' 表示取文本内容） */
function extractAttr($el, attr) {
  if (attr === 'text') return $el.text().trim();
  if (attr === 'html') return $el.html()?.trim() || '';
  return $el.attr(attr)?.trim() || '';
}

/** 按规则列表依次尝试提取，返回第一个非空值 */
function extractField($, rules) {
  for (const rule of rules) {
    const $el = $(rule.selector);
    if (!$el.length) continue;
    const val = extractAttr($el.first(), rule.attr);
    if (val) return val;
  }
  return '';
}

/** 提取正文原始 HTML/文本（移除干扰元素，净化交给 sanitizeBody） */
function extractContent($, rules) {
  for (const rule of rules) {
    const $el = $(rule.selector);
    if (!$el.length) continue;

    const $clone = $el.first().clone();
    if (rule.removeSelectors?.length) {
      $clone.find(rule.removeSelectors.join(',')).remove();
    }

    if (rule.type === 'text') {
      return $clone.text().replace(/\s+/g, ' ').trim();
    }
    return $clone.html()?.trim() || '';
  }
  return '';
}

/** 解析详情页，返回结构化数据 */
function parseDetail($, url, cfg) {
  const dp = cfg.detailPage;
  const rawContent = extractContent($, dp.content);
  const content = rawContent
    ? decodeNumericEntities(sanitizeBody($, $('<div>').html(rawContent), { unwrap: dp.unwrap }))
    : '';

  return {
    title: extractField($, dp.title),
    pubDate: extractField($, dp.time),
    source: extractField($, dp.source),
    content,
    summary: content ? plainText($, content, 200) : '',
    url,
  };
}

// ================================================================
// 路由（default handler 按 URL 特征分流）
// ================================================================

const router = createCheerioRouter();

let _cfg = SITE_CONFIG;   // 合并 input.config 后的生效配置
let _listUrlRe = null;    // 列表页 URL 特征正则
let _pushed = 0;
let _limit = Infinity;
let _state = null;        // 增量采集状态（启用时非 null）

/** 列表页：提取详情链接（增量过滤）入队 */
async function handleList({ $, request, enqueueLinks, log }) {
  if (_pushed >= _limit) return;

  const items = _cfg.listPage.items;
  const hrefs = [];
  $(items.container).each((_, el) => {
    const $el = $(el);
    const href = items.link.selector
      ? $el.find(items.link.selector).attr(items.link.attr)
      : $el.attr(items.link.attr);
    if (href) hrefs.push(new URL(href, request.url).href);
  });

  const filtered = _state ? _state.filter(hrefs) : hrefs;
  const result = await enqueueLinks({ urls: filtered, strategy: 'all' });
  log.info(`列表页 ${request.url} → 抓取 ${hrefs.length} 条，入队 ${result.processedRequests.length} 条（增量过滤 ${hrefs.length - filtered.length}）`);
}

/** 详情页：提取元数据与正文并推送 */
async function handleDetail({ $, request, log }) {
  if (_pushed >= _limit) return;
  const idx = _pushed;
  _pushed = idx + 1;

  const data = parseDetail($, request.url, _cfg);
  await Dataset.pushData({
    title: data.title,
    pubDate: data.pubDate,
    source: data.source,
    summary: data.summary,
    content: data.content,
    url: request.url,
    crawledAt: new Date().toISOString(),
  });
  if (_state) _state.add(request.url);
  log.info(`✓ [${idx + 1}/${_limit}] ${data.title.slice(0, 40)}`);
}

router.addDefaultHandler(async ({ $, request, enqueueLinks, log }) => {
  if (_listUrlRe.test(request.url)) {
    await handleList({ $, request, enqueueLinks, log });
  } else {
    await handleDetail({ $, request, log });
  }
});

// ================================================================
// 主入口
// ================================================================

await Actor.main(async () => {
  const input = (await Actor.getInput()) || {};
  _cfg = deepMerge(SITE_CONFIG, input.config || {});
  _listUrlRe = listUrlPattern(_cfg);

  const startPage = input.startPage ?? 1;
  const endPage = input.endPage ?? 2;
  const maxItems = input.maxItems ?? 50;
  const maxConcurrency = input.maxConcurrency ?? 5;
  const incremental = input.incremental ?? true;

  _limit = maxItems;

  log.info(`站点: ${_cfg.name} (${_cfg.baseUrl}${_cfg.listPath})`);
  log.info(`采集配置: pages=[${startPage}..${endPage}] maxItems=${maxItems} concurrency=${maxConcurrency} incremental=${incremental}`);

  // 增量采集状态（actor 级 KV 持久化，跨运行保持）
  if (incremental) {
    _state = await createIncrementalState('crawled:urls', { enabled: true });
    log.info(`增量采集已开启，历史已采集 ${_state.size()} 条`);
  }

  // 种子请求：列表页入队（无需 label，default handler 按 URL 分流）
  const queue = await Actor.openRequestQueue();
  const initialRequests = [];
  for (let page = startPage; page <= endPage; page++) {
    initialRequests.push({ url: buildListUrl(_cfg, page) });
  }
  await queue.addRequests(initialRequests);
  log.info(`种子请求: ${initialRequests.length} 个列表页`);

  // 爬虫（不设 maxRequestsPerCrawl —— 重试次数会重复计数导致提前终止，
  // 采集条数由 _limit 精确控制）
  const crawler = new CheerioCrawler({
    requestHandler: router,
    requestQueue: queue,
    maxConcurrency,
    maxRequestRetries: 3,
    retryOnBlocked: true,
    useSessionPool: true,
    sessionPoolOptions: {
      maxPoolSize: 10,
      sessionOptions: { maxUsageCount: 50 },
    },
    requestHandlerTimeoutSecs: 30,
  });

  try {
    await crawler.run();
  } finally {
    // 无论成功失败都落盘增量状态（崩溃时丢失当次新增，可接受）
    if (_state) await _state.flush();
  }

  // KV Store 统计 + 运行计数（actor 级持久）
  await saveCrawlSummary({
    name: _cfg.name,
    startPage, endPage, maxItems, maxConcurrency, incremental,
    scraped: _pushed,
    crawledAt: new Date().toISOString(),
  });

  const runNo = await bumpRunCounter();
  log.info(`运行完成 #${runNo}，共采集 ${_pushed} 条`);
  await Actor.setValue('OUTPUT', { items: _pushed });
});

// ================================================================
// 深度合并工具（input.config 覆盖默认配置）
// ================================================================
function deepMerge(target, source) {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      result[key] = deepMerge(result[key] || {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}
