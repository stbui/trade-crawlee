/**
 * 永州市公共资源交易中心 — 工程建设·招标公告 采集器
 *
 * Crawlee CheerioCrawler 框架实现（官方 apify/crawlee SDK 直跑）
 * - 路由: default handler 按 URL 特征分流（宿主队列不持久化 userData/label）：
 *   列表页 → 详情链接入队 / 其余 → 提取元数据与正文
 * - 队列、数据集、日志全部走宿主 API（queue_run_<runId> / run 数据集 / apify_run_log）
 * - 自动去重、重试、并发控制、会话池 + 增量采集（已采集 URL 持久化到 actor 级 KV）
 *
 * 站点: https://ggzy.yzcity.gov.cn/jyxx/003001/003001001/about-trade.html
 * 站点结构（webBuilder 建站系统，TRS 变体）:
 *   - 列表页: <ul class="wb-data-item"><li class="wb-data-list">
 *               <a class="wb-data-infor" href="..." title="[区域]标题[招标公告]">…</a>
 *               <span class="wb-data-date">2026-06-12</span></li></ul>
 *   - 分页（mricode.pagination，pageIndex 0 起）:
 *       第 1 页 = about-trade.html
 *       第 2~100 页 = /{N}.html（N=2..100）
 *       第 >100 页 = about-trade.html?categoryNum=003001001&pageIndex={N}
 *   - 详情链接两种形态:
 *       内部静态页: /jyxx/003001/003001001/{分类}/{yyyyMMdd}/{uuid}.html —— 正文可采
 *       SPA 链接:   https://yongzhou.hnsggzy.com/#/resources/transactionDetail/… ——
 *                   hash 路由 React SPA，Cheerio 无法采正文，直接以元数据落库
 *   - 详情页: h1 标题 / .ewb-article-sources 含「信息时间：YYYY-MM-DD」/
 *             .ewb-article-info 正文 / .ewb-article-add 附件
 */
import { Actor, Dataset, log } from 'apify';
import { CheerioCrawler, createCheerioRouter } from 'crawlee';
import {
  sanitizeBody, decodeNumericEntities,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from './utils.mjs';

// ================================================================
// 网站配置
// ================================================================

const SITE_CONFIG = {
  name: '永州市公共资源交易中心-招标公告',
  baseUrl: 'https://ggzy.yzcity.gov.cn',
  /** 列表栏目路径（不含尾斜杠） */
  listPath: '/jyxx/003001/003001001',
  /** 第 1 页文件名（webBuilder 约定） */
  listFileName: 'about-trade.html',
  /** 列表页 URL 特征正则 */
  listUrlPattern: /about-trade\.html(?:[?#].*)?$|\/\d+\.html(?:[?#].*)?$/,
  /** SPA 详情链接特征（跨站 hash 路由，无法用 Cheerio 采正文） */
  spaUrlPattern: /hnsggzy\.com\/#/,
};

/** 构建列表页 URL（webBuilder 分页规则） */
function buildListUrl(cfg, page) {
  const root = `${cfg.baseUrl}${cfg.listPath}`;
  if (page <= 1) return `${root}/${cfg.listFileName}`;
  if (page <= 100) return `${root}/${page}.html`;
  return `${root}/${cfg.listFileName}?categoryNum=${cfg.listPath.split('/').pop()}&pageIndex=${page}`;
}

/** 标题前缀 [区域] → 区域名 */
function extractRegion(title) {
  const m = String(title || '').match(/^\[(.+?)\]/);
  return m ? m[1] : '';
}

// ================================================================
// 详情页解析
// ================================================================

/** 解析详情页，返回结构化数据 */
function parseDetail($, url) {
  const title = $('h1').first().text().replace(/\s+/g, ' ').trim() || '';
  const sourcesText = $('.ewb-article-sources').first().text() || '';
  const pubDate = sourcesText.match(/信息时间[：:]\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2})/)?.[1]?.replace(/\//g, '-') || '';

  const $info = $('.ewb-article-info').first();
  const rawContent = $info.length
    ? $info.clone().find('script, style, iframe, noscript').remove().end().html()?.trim() || ''
    : '';
  const content = rawContent
    ? decodeNumericEntities(sanitizeBody($, $('<div>').html(rawContent), { unwrap: ['span', 'strong', 'font'] }))
    : '';

  const attachments = $('.ewb-article-add a').map((_, el) => {
    const name = $(el).attr('title') || $(el).text().trim();
    const href = $(el).attr('href');
    return name && href ? { name, url: new URL(href, url).href } : null;
  }).get().filter(Boolean);

  return {
    title,
    region: extractRegion(title),
    pubDate,
    content,
    attachments,
    url,
  };
}

// ================================================================
// 路由（default handler 按 URL 特征分流）
// ================================================================

const router = createCheerioRouter();

let _cfg = SITE_CONFIG;
let _pushed = 0;
let _limit = Infinity;
let _state = null; // 增量采集状态（启用时非 null）

/** 列表页：静态详情链接入队（增量过滤），SPA 链接直接以元数据落库 */
async function handleList({ $, request, enqueueLinks, log }) {
  const items = [];
  $('ul.wb-data-item li.wb-data-list').each((_, el) => {
    const $el = $(el);
    const $a = $el.find('a.wb-data-infor').first();
    const href = $a.attr('href');
    if (!href) return;
    items.push({
      url: new URL(href, request.url).href,
      title: ($a.attr('title') || $a.text()).replace(/\s+/g, ' ').trim(),
      date: $el.find('span.wb-data-date').first().text().trim(),
    });
  });

  const seen = _state ? _state.filter(items.map((i) => i.url)) : items.map((i) => i.url);
  const seenSet = new Set(seen);
  const toEnqueue = [];
  let spaPushed = 0;

  for (const item of items) {
    if (!seenSet.has(item.url)) continue;
    if (_pushed >= _limit) break;

    if (_cfg.spaUrlPattern.test(item.url)) {
      // SPA 详情：无法采正文，落元数据记录
      const idx = _pushed++;
      spaPushed++;
      await Dataset.pushData({
        title: item.title,
        region: extractRegion(item.title),
        pubDate: item.date,
        content: '',
        attachments: [],
        url: item.url,
        detailType: 'spa',
        crawledAt: new Date().toISOString(),
      });
      if (_state) _state.add(item.url);
      log.info(`◇ [${idx + 1}/${_limit}] SPA ${item.title.slice(0, 40)}`);
    } else {
      toEnqueue.push(item.url);
    }
  }

  const result = await enqueueLinks({ urls: toEnqueue, strategy: 'all' });
  log.info(`列表页 ${request.url} → 抓取 ${items.length} 条，静态详情入队 ${result.processedRequests.length}，SPA 直落 ${spaPushed}`);
}

/** 详情页：提取元数据与正文并推送 */
async function handleDetail({ $, request, log }) {
  if (_pushed >= _limit) return;
  const idx = _pushed;
  _pushed = idx + 1;

  const data = parseDetail($, request.url);
  await Dataset.pushData({
    title: data.title,
    region: data.region,
    pubDate: data.pubDate,
    content: data.content,
    attachments: data.attachments,
    url: data.url,
    detailType: 'html',
    crawledAt: new Date().toISOString(),
  });
  if (_state) _state.add(request.url);
  log.info(`✓ [${idx + 1}/${_limit}] ${data.title.slice(0, 40)} (${data.pubDate || '无日期'})`);
}

router.addDefaultHandler(async ({ $, request, enqueueLinks, log }) => {
  if (_cfg.listUrlPattern.test(request.url)) {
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
  _cfg = { ...SITE_CONFIG, ...(input.config || {}) };

  const startPage = input.startPage ?? 1;
  const endPage = input.endPage ?? 2;
  const maxItems = input.maxItems ?? 50;
  const maxConcurrency = input.maxConcurrency ?? 5;
  const incremental = input.incremental ?? true;

  _limit = maxItems;

  log.info(`站点: ${_cfg.name} (${_cfg.baseUrl}${_cfg.listPath}/${_cfg.listFileName})`);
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
