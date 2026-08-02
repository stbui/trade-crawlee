/**
 * 永州市医保局 — 通知公告采集器
 *
 * Crawlee v3 CheerioCrawler 框架实现（经宿主 crawlee-adapter 对接存储）
 * - 路由: default handler 按 URL 特征分流（宿主队列不持久化 userData/label，
 *   因此不依赖 label 路由）: 列表页 URL 含 zwgk_right，其余按详情页处理
 * - 队列、数据集、日志全部走宿主 API（queue_run_<runId> / run 数据集 / apify_run_log）
 * - 自动去重、重试、并发控制、会话池 + 增量采集（已采集 URL 持久化到 actor 级 KV）
 *
 * 采集目标: https://ybj.yzcity.gov.cn/ybj/0201/zwgk_right.shtml
 * 站点结构:
 *   - 列表页: <ul class="xbnewlists"><li><a>标题</a></li></ul>，分页 zwgk_right_N.shtml
 *   - 详情页: meta ArticleTitle/PubDate/ContentSource + UCAPCONTENT 正文 + 信息表格
 *             （<td><strong>索引号:</strong></td> → 下一个 <td>）
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
import {
  sanitizeBody, plainText, buildPageUrl,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from '../sdk/crawlee-utils.mjs';

const { CheerioCrawler, createCheerioRouter, RequestQueue, log } = await setupCrawlee();

// ================================================================
// 站点配置
// ================================================================

const BASE = 'https://ybj.yzcity.gov.cn';
const LIST_PATH = '/ybj/0201/zwgk_right';

/** 列表页 URL：第 1 页 zwgk_right.shtml，第 N 页 zwgk_right_N.shtml */
function buildListUrl(page) {
  return buildPageUrl(`${BASE}${LIST_PATH}.shtml`, page, { mode: 'suffix' });
}

/** 列表页 URL 特征：含 zwgk_right（详情页为 /yyyyMM/<hash>.shtml，无此特征） */
const LIST_URL_RE = /zwgk_right/;

// ================================================================
// 字段提取
// ================================================================

/** 从 info 表格提取字段: <td><strong>Label:</strong></td> → 下一个 <td> */
function extractMeta($, label) {
  const strong = $(`td strong:contains("${label}")`).first();
  if (!strong.length) return '';
  const row = strong.closest('tr');
  const td = strong.closest('td');
  const idx = row.find('td').index(td);
  return row.find('td').eq(idx + 1).text().trim();
}

/** 解析详情页，返回结构化数据 */
function parseDetail($, url) {
  const title = $('meta[name="ArticleTitle"]').attr('content')
    || $('meta[name="title"]').attr('content')
    || $('.title_cen').text().trim()
    || $('ucaptitle').text().trim()
    || '';

  const pubDate = $('meta[name="PubDate"]').attr('content')
    || $('meta[name="Pubdate"]').attr('content')
    || $('publishtime').first().text().trim()
    || '';

  const contentEl = $('UCAPCONTENT').length ? $('UCAPCONTENT') : $('.zwgk_comr3.line');
  const content = sanitizeBody($, contentEl);

  return {
    title,
    pubDate,
    source: extractMeta($, '发文机关') || $('meta[name="ContentSource"]').attr('content')?.trim() || '',
    indexNumber: extractMeta($, '索引号'),
    content,
    summary: plainText($, content, 200),
    url,
  };
}

// ================================================================
// 路由（default handler 按 URL 特征分流）
// ================================================================

const router = createCheerioRouter();

let _pushed = 0;
let _limit = Infinity;
let _endPage = 1;
let _state = null; // 增量采集状态（启用时非 null）

/** 列表页：抓取详情链接（增量过滤）后入队 */
async function handleList({ $, request, enqueueLinks, log }) {
  if (_pushed >= _limit) return;

  const hrefs = [];
  $('ul.xbnewlists li a').each((_, el) => {
    const href = $(el).attr('href');
    if (href) hrefs.push(new URL(href, request.url).href);
  });

  const filtered = _state ? _state.filter(hrefs) : hrefs;
  const result = await enqueueLinks({ urls: filtered, strategy: 'all' });
  log.info(`列表页 ${request.url} → 抓取 ${hrefs.length} 条，入队 ${result.processedRequests.length} 条（增量过滤 ${hrefs.length - filtered.length}）`);
}

/** 详情页：提取元数据与正文并推送 */
async function handleDetail({ $, request, log }) {
  if (_pushed >= _limit) return;
  const data = parseDetail($, request.url);
  const idx = _pushed;
  _pushed = idx + 1;

  const ok = await ActorKit.pushData({
    title: data.title,
    indexNumber: data.indexNumber,
    source: data.source,
    pubDate: data.pubDate,
    summary: data.summary,
    content: data.content,
    url: request.url,
    crawledAt: new Date().toISOString(),
  });

  if (ok) {
    if (_state) _state.add(request.url);
    log.info(`✓ [${idx + 1}/${_limit}] ${data.title.slice(0, 40)}`);
  } else {
    log.warn(`✗ pushData 失败: ${request.url}`);
  }
}

router.addDefaultHandler(async ({ $, request, enqueueLinks, log }) => {
  if (LIST_URL_RE.test(request.url)) {
    await handleList({ $, request, enqueueLinks, log });
  } else {
    await handleDetail({ $, request, log });
  }
});

// ================================================================
// 主入口
// ================================================================

await ActorKit.main(async () => {
  const input = ActorKit.getInput() || {};
  const startPage = input.startPage ?? 1;
  const endPage = input.endPage ?? 2;
  const maxItems = input.maxItems ?? 100;
  const maxConcurrency = input.maxConcurrency ?? 5;
  const incremental = input.incremental ?? true;

  _limit = maxItems;
  _endPage = endPage;

  log.info(`采集配置: pages=[${startPage}..${endPage}] maxItems=${maxItems} concurrency=${maxConcurrency} incremental=${incremental}`);

  // 增量采集状态（actor 级 KV 持久化，跨运行保持）
  if (incremental) {
    _state = await createIncrementalState('crawled:urls', { enabled: true });
    log.info(`增量采集已开启，历史已采集 ${_state.size()} 条`);
  }

  // 种子请求：列表页入队（无需 label，default handler 按 URL 分流）
  const queue = await RequestQueue.open();
  const initialRequests = [];
  for (let page = startPage; page <= endPage; page++) {
    initialRequests.push({ url: buildListUrl(page) });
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
    name: '永州市医保局-通知公告',
    startPage, endPage, maxItems, maxConcurrency, incremental,
    scraped: _pushed,
    crawledAt: new Date().toISOString(),
  });

  const runNo = await bumpRunCounter();
  log.info(`运行完成 #${runNo}，共采集 ${_pushed} 条`);
});
