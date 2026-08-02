/**
 * 武汉市财政局 — 信息公开·数据统计 采集器
 *
 * Crawlee v3 CheerioCrawler 框架实现（经宿主 crawlee-adapter 对接存储）
 * - 路由: default handler 按 URL 特征分流（宿主队列不持久化 userData/label）：
 *   栏目根/分页（.../SJTJ/ 或 .../SJTJ/index_N.html）→ 详情链接入队 / 其余 → 提取元数据与正文
 * - 队列、数据集、日志全部走宿主 API（queue_run_<runId> / run 数据集 / apify_run_log）
 * - 自动去重、重试、并发控制、会话池 + 增量采集（已采集 URL 持久化到 actor 级 KV）
 *
 * 采集目标: https://czj.wuhan.gov.cn/FBJD/XXGKML/SJTJ/
 * 站点结构:
 *   - 列表页: <ul class="info-list"><li><a href="./202607/t20260730_xxx.html">标题</a><span>2026-07-24</span></li></ul>
 *   - 分页: 第 1 页 = SJTJ/，第 N 页 = SJTJ/index_{N-1}.html（TRS createPageHTML）
 *   - 详情页: meta ArticleTitle/PubDate/ContentSource + #article-box 内 .trs_editor_view 正文
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
import {
  sanitizeBody, decodeNumericEntities, plainText,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from '../sdk/crawlee-utils.mjs';

const { CheerioCrawler, createCheerioRouter, RequestQueue, log } = await setupCrawlee();

// ================================================================
// 站点配置
// ================================================================

const BASE = 'https://czj.wuhan.gov.cn';
const LIST_DIR = '/FBJD/XXGKML/SJTJ';

/** 列表页 URL：第 1 页为栏目根，第 N 页为 index_{N-1}.html（TRS 分页形态，本地保留） */
function buildListUrl(page) {
  if (page <= 1) return `${BASE}${LIST_DIR}/`;
  return `${BASE}${LIST_DIR}/index_${page - 1}.html`;
}

// ================================================================
// 详情页解析
// ================================================================

/** 解析详情页，返回结构化数据 */
function parseDetail($, url) {
  const title = $('meta[name="ArticleTitle"]').attr('content')
    || $('h2').first().text().trim()
    || $('title').first().text().trim()
    || '';

  const pubDate = $('meta[name="PubDate"]').attr('content') || '';

  const source = $('meta[name="ContentSource"]').attr('content') || '';

  // 正文：TRS 编辑器容器优先，回退 #article-box
  const editor = $('#article-box .trs_editor_view').first();
  const contentEl = editor.length ? editor : $('#article-box').first();
  const content = decodeNumericEntities(sanitizeBody($, contentEl, { unwrap: ['span', 'strong'] }));

  return {
    title,
    pubDate: pubDate.trim(),
    source: source.trim(),
    content,
    summary: plainText($, content, 200),
    url,
  };
}

// ================================================================
// 路由（default handler 按 URL 特征分流）
// ================================================================

const router = createCheerioRouter();

/** 列表页 URL 特征：栏目根（.../SJTJ/）或分页（.../SJTJ/index_N.html）；其余一律按详情页处理 */
const LIST_URL_RE = /\/SJTJ\/(index_\d+\.html)?$/;

let _pushed = 0;
let _limit = Infinity;
let _state = null; // 增量采集状态（启用时非 null）

/** 列表页：提取详情链接（增量过滤）入队 */
async function handleList({ $, request, enqueueLinks, log }) {
  if (_pushed >= _limit) return;

  const hrefs = [];
  $('ul.info-list li a').each((_, el) => {
    const href = $(el).attr('href');
    if (href) hrefs.push(new URL(href, request.url).href);
  });

  const filtered = _state ? _state.filter(hrefs) : hrefs;
  const result = await enqueueLinks({ urls: filtered, strategy: 'all' });
  log.info(`列表页 ${request.url} → 抓取 ${hrefs.length} 条，入队 ${result.processedRequests.length} 条（增量过滤 ${hrefs.length - filtered.length}）`);
}

/** 详情页：提取元数据与正文并推送 */
async function handleDetail({ $, request, log }) {
  const data = parseDetail($, request.url);
  if (_pushed >= _limit) return;
  const idx = _pushed;
  _pushed = idx + 1;

  const ok = await ActorKit.pushData({
    title: data.title,
    pubDate: data.pubDate,
    source: data.source,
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
  const maxItems = input.maxItems ?? 50;
  const maxConcurrency = input.maxConcurrency ?? 5;
  const incremental = input.incremental ?? true;

  _limit = maxItems;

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
    name: '武汉市财政局-数据统计',
    startPage, endPage, maxItems, maxConcurrency, incremental,
    scraped: _pushed,
    crawledAt: new Date().toISOString(),
  });

  const runNo = await bumpRunCounter();
  log.info(`运行完成 #${runNo}，共采集 ${_pushed} 条`);
});
