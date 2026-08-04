/**
 * 永州市公共资源交易中心 — 交易信息三大类采集器（工程建设 / 政府采购 / 产权交易）
 *
 * Crawlee CheerioCrawler 框架实现（官方 apify/crawlee SDK 直跑）
 * - 路由: default handler 按 URL 特征分流（宿主队列不持久化 userData/label）：
 *   列表页 → 详情链接入队 / 其余 → 提取元数据与正文
 * - 队列、数据集、日志全部走宿主 API（queue_run_<runId> / run 数据集 / apify_run_log）
 * - 自动去重、重试、并发控制、会话池 + 增量采集（已采集 URL 持久化到 actor 级 KV）
 *
 * 站点: https://ggzy.yzcity.gov.cn/jyxx/
 * 站点结构（webBuilder 建站系统，TRS 变体）:
 *   - 分类树: /jyxx/<6位大类>/<9位栏目>/about-trade.html，二级栏目页为聚合页
 *     （政府采购·招标公告 003002001 聚合公开招标/竞争性谈判/磋商/询价/单一来源/其他；
 *      工程建设·招标计划 003001006 聚合房屋市政/交通/水利/工业/其他）
 *   - 列表页: <ul class="wb-data-item"><li class="wb-data-list">
 *               <a class="wb-data-infor" href="..." title="[区域]标题">…</a>
 *               <span class="wb-data-date">2026-06-12</span></li></ul>
 *   - 分页（mricode.pagination，pageIndex 0 起）:
 *       第 1 页 = about-trade.html
 *       第 2~100 页 = /{N}.html（N=2..100）
 *       第 >100 页 = about-trade.html?categoryNum=<栏目号>&pageIndex={N}
 *   - 详情链接两种形态:
 *       内部静态页: /jyxx/<大类>/<栏目>/<三级分类>/<yyyyMMdd>/<uuid>.html ——
 *                   路径第 4 段为三级分类号，正文可采
 *       SPA 链接:   https://yongzhou.hnsggzy.com/#/resources/transactionDetail/… ——
 *                   hash 路由 React SPA，Cheerio 无法采正文，直接以元数据落库
 *   - 详情页: h1 标题 / .ewb-article-sources 含「信息时间：YYYY-MM-DD」/
 *             .ewb-article-info 正文 / .ewb-article-add 附件
 *   - 分类字段: 每条记录输出 category/subCategory/leafCategory 三级，
 *     一律从 URL 路径栏目号推导（列表页 9 位栏目号 / 详情页 12 位三级号），不依赖标题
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
  name: '永州市公共资源交易中心-交易信息',
  baseUrl: 'https://ggzy.yzcity.gov.cn',
  /** 第 1 页文件名（webBuilder 约定） */
  listFileName: 'about-trade.html',
  /** 列表页 URL 特征正则 */
  listUrlPattern: /about-trade\.html(?:[?#].*)?$|\/\d+\.html(?:[?#].*)?$/,
  /** SPA 详情链接特征（跨站 hash 路由，无法用 Cheerio 采正文） */
  spaUrlPattern: /hnsggzy\.com\/#/,
};

/**
 * 分类树（与站点导航一致，仅保留有效栏目）
 * path 规则: /jyxx/<6位大类>/<9位二级栏目>[/<12位三级栏目>]
 * 采集策略: 只采二级栏目列表页（聚合页），三级分类从详情 URL 推导，避免重复采集
 */
const CATEGORY_TREE = [
  {
    name: '工程建设', path: '/jyxx/003001',
    children: [
      { name: '招标公告', path: '/jyxx/003001/003001001' },
      { name: '变更答疑', path: '/jyxx/003001/003001002' },
      { name: '中标候选人公示', path: '/jyxx/003001/003001003' },
      { name: '其他公示', path: '/jyxx/003001/003001004' },
      { name: '中标结果公告', path: '/jyxx/003001/003001005' },
      {
        name: '招标计划', path: '/jyxx/003001/003001006',
        children: [
          { name: '房屋市政', path: '/jyxx/003001/003001006/003001006001' },
          { name: '交通', path: '/jyxx/003001/003001006/003001006002' },
          { name: '水利', path: '/jyxx/003001/003001006/003001006003' },
          { name: '工业', path: '/jyxx/003001/003001006/003001006004' },
          { name: '其他', path: '/jyxx/003001/003001006/003001006005' },
        ],
      },
    ],
  },
  {
    name: '政府采购', path: '/jyxx/003002',
    children: [
      {
        name: '招标公告', path: '/jyxx/003002/003002001',
        children: [
          { name: '公开招标', path: '/jyxx/003002/003002001/003002001001' },
          { name: '竞争性谈判', path: '/jyxx/003002/003002001/003002001002' },
          { name: '竞争性磋商', path: '/jyxx/003002/003002001/003002001003' },
          { name: '询价', path: '/jyxx/003002/003002001/003002001004' },
          { name: '单一来源', path: '/jyxx/003002/003002001/003002001005' },
          { name: '其他', path: '/jyxx/003002/003002001/003002001006' },
        ],
      },
      { name: '变更答疑', path: '/jyxx/003002/003002002' },
      { name: '中标公示', path: '/jyxx/003002/003002003' },
      { name: '其他公示', path: '/jyxx/003002/003002004' },
    ],
  },
  {
    name: '产权交易', path: '/jyxx/003003',
    children: [
      { name: '交易公告', path: '/jyxx/003003/003003001' },
      { name: '成交公示', path: '/jyxx/003003/003003002' },
      { name: '变更流拍公告', path: '/jyxx/003003/003003003' },
      // 003003004 变更公告（2022 年发布）为历史栏目，不采
    ],
  },
];

/** 栏目号 → {category, subCategory, leaf} 映射（flatten CATEGORY_TREE） */
const CATEGORY_INDEX = {};
/** 种子栏目路径（全部二级栏目，聚合页） */
let LIST_PATHS = [];

(function buildCategoryIndex() {
  const walk = (node, category, subCategory) => {
    if (node.children) {
      for (const child of node.children) walk(child, category, node.name);
    } else {
      const num = node.path.split('/').pop();
      CATEGORY_INDEX[num] = {
        category,
        subCategory: subCategory || node.name,
        leaf: subCategory ? node.name : '',
      };
    }
  };
  for (const top of CATEGORY_TREE) {
    if (top.children) {
      for (const child of top.children) walk(child, top.name, null);
    }
  }
  // 种子: 全部二级栏目（path 深度 = 2，含聚合页，无论是否有三级 children）
  const collect = (node, depth) => {
    if (depth === 2) { LIST_PATHS.push(node.path); return; }
    if (node.children) for (const child of node.children) collect(child, depth + 1);
  };
  for (const top of CATEGORY_TREE) collect(top, 1);
})();

/** 从 URL 推导分类（详情 URL 优先 12 位三级号，其次 9 位栏目号；SPA 链接返回空） */
function categorize(url) {
  const nums = [];
  for (const seg of String(url).split('/')) {
    if (/^\d{9}$/.test(seg) || /^\d{12}$/.test(seg)) nums.push(seg);
  }
  for (let i = nums.length - 1; i >= 0; i--) {
    const info = CATEGORY_INDEX[nums[i]];
    if (info) return info;
  }
  return { category: '', subCategory: '', leaf: '' };
}

/** 构建列表页 URL（webBuilder 分页规则，categoryNum 取当前栏目号） */
function buildListUrl(cfg, listPath, page) {
  const root = `${cfg.baseUrl}${listPath}`;
  if (page <= 1) return `${root}/${cfg.listFileName}`;
  if (page <= 100) return `${root}/${page}.html`;
  return `${root}/${cfg.listFileName}?categoryNum=${listPath.split('/').pop()}&pageIndex=${page}`;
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
  const listCats = categorize(request.url); // 列表页自身的分类（SPA 链接 fallback 用）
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
      // SPA 详情：无法采正文，落元数据记录（分类 fallback 列表页自身栏目）
      const idx = _pushed++;
      spaPushed++;
      await Dataset.pushData({
        title: item.title,
        region: extractRegion(item.title),
        pubDate: item.date,
        content: '',
        attachments: [],
        url: item.url,
        category: listCats.category,
        subCategory: listCats.subCategory,
        leafCategory: listCats.leaf,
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
  const cats = categorize(request.url); // 详情 URL 含 12 位三级分类号，最精确
  await Dataset.pushData({
    title: data.title,
    region: data.region,
    pubDate: data.pubDate,
    content: data.content,
    attachments: data.attachments,
    url: data.url,
    category: cats.category,
    subCategory: cats.subCategory,
    leafCategory: cats.leaf,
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
  // 分类过滤: 输入栏目路径前缀，如 ['/jyxx/003002'] 仅采政府采购；留空 = 全采
  const categoryFilter = Array.isArray(input.categories) ? input.categories : [];

  _limit = maxItems;

  // 种子栏目（可被 categoryFilter 过滤）
  let listPaths = LIST_PATHS;
  if (categoryFilter.length > 0) {
    listPaths = LIST_PATHS.filter((p) => categoryFilter.some((f) => p.startsWith(f)));
  }
  if (listPaths.length === 0) {
    log.warning('分类过滤后无可用栏目，退出');
    return;
  }

  log.info(`站点: ${_cfg.name} (${_cfg.baseUrl}/jyxx/)`);
  log.info(`采集配置: pages=[${startPage}..${endPage}] maxItems=${maxItems} concurrency=${maxConcurrency} incremental=${incremental}`);
  log.info(`分类: ${listPaths.length}/${LIST_PATHS.length} 个二级栏目 → ${listPaths.map((p) => p.split('/').pop()).join(', ')}`);

  // 增量采集状态（actor 级 KV 持久化，跨运行保持）
  if (incremental) {
    _state = await createIncrementalState('crawled:urls', { enabled: true });
    log.info(`增量采集已开启，历史已采集 ${_state.size()} 条`);
  }

  // 种子请求：每个分类的列表页入队（无需 label，default handler 按 URL 分流）
  const queue = await Actor.openRequestQueue();
  const initialRequests = [];
  for (const path of listPaths) {
    for (let page = startPage; page <= endPage; page++) {
      initialRequests.push({ url: buildListUrl(_cfg, path, page) });
    }
  }
  await queue.addRequests(initialRequests);
  log.info(`种子请求: ${initialRequests.length} 个列表页（${listPaths.length} 个分类）`);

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
