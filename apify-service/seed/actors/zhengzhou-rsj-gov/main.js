/**
 * 郑州市人力资源和社会保障局 — 政务公开·新闻发布 采集器
 *
 * Crawlee v3 CheerioCrawler 框架实现（经宿主 crawlee-adapter 对接存储）
 * - 路由: default handler 按 URL 特征分流（宿主队列不持久化 userData/label）：
 *   ?a=dir 列表页 → 提取详情链接 + 下一页入队 / 其余（.jhtml）→ 提取元数据与正文
 * - 队列、数据集、日志全部走宿主 API（queue_run_<runId> / run 数据集 / apify_run_log）
 * - 自动去重、重试、并发控制、会话池 + 增量采集（已采集 URL 持久化到 actor 级 KV）
 *
 * 采集目标: https://public.zhengzhou.gov.cn/?a=dir&d=15&c=176291&f=176522
 * 站点结构:
 *   - 列表页: <ul class="page-list"> 内每条记录 = <a class="list_item_pubinfo_a">标题</a>
 *              + 兄弟 <ul class="pubinfo-card">（索引号/发布机构/关键词/成文日期/发布日期）
 *   - 分页: 同 URL 追加 &page=N，<a class="next"> 下一页
 *   - 详情页: <div class="content-title"> 标题 + <div class="content-txt"> 正文
 *              + <div class="pubinfo-card-wrap"> 同款元数据卡片
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
import {
  sanitizeBody, decodeNumericEntities, plainText, buildPageUrl,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from '../sdk/crawlee-utils.mjs';

const { CheerioCrawler, createCheerioRouter, RequestQueue, log } = await setupCrawlee();

// ================================================================
// 站点配置
// ================================================================

const BASE_URL = 'https://public.zhengzhou.gov.cn';
const LIST_PATH = '/?a=dir&d=15&c=176291&f=176522';

/** 列表页 URL：第 1 页无 page 参数，第 N 页追加 &page=N */
function buildListUrl(page) {
  return buildPageUrl(`${BASE_URL}${LIST_PATH}`, page, { mode: 'param' });
}

// ================================================================
// 解析工具
// ================================================================

/** 解析元数据卡片（ul.pubinfo-card）：i[title] 为字段名、em 为值 */
function parseCard($, $card) {
  if (!$card || !$card.length) return {};
  const meta = {};
  $card.find('li').each((_, li) => {
    const $li = $(li);
    const key = $li.find('i').attr('title');
    const val = $li.find('em').text().trim();
    if (key) meta[key] = val;
  });
  return meta;
}

/**
 * 解析详情页，返回结构化数据。
 * 站点同一栏目下的详情页存在两套模板：
 *  - public.zhengzhou.gov.cn（主域）: .content-title + .content-txt + .pubinfo-card-wrap 元数据卡片
 *  - zzrs.zhengzhou.gov.cn（子域）: .big-title + .news_content_content + .small-title（来源/时间文本）
 */
function parseDetail($, url) {
  const meta = parseCard($, $('.pubinfo-card-wrap ul.pubinfo-card'));

  const title = $('.content-title').first().text().trim()
    || $('.big-title').first().text().trim()
    || $('h2').first().text().trim()
    || $('title').first().text().trim()
    || '';

  const content = decodeNumericEntities(sanitizeBody($, $('.content-txt, .news_content_content').first(), { unwrap: ['span', 'strong'] }));

  // 子域模板：small-title 形如「来源：市人社维权服务中心  时间：2026-04-01 15:56:12」
  const smallTitle = $('.small-title').first().text().trim();
  const srcMatch = smallTitle.match(/来源：([^　\s]+)/);
  const timeMatch = smallTitle.match(/时间：(\d{4}-\d{2}-\d{2})/);

  return {
    title,
    indexNumber: meta['索引号'] || '',
    agency: meta['发布机构'] || (srcMatch ? srcMatch[1] : ''),
    keywords: meta['关键词'] || '',
    docDate: meta['成文日期'] || (timeMatch ? timeMatch[1] : ''),
    pubDate: meta['发布日期'] || (timeMatch ? timeMatch[1] : ''),
    content,
    summary: plainText($, content, 200),
    url,
  };
}

// ================================================================
// 路由（default handler 按 URL 特征分流）
// ================================================================

const router = createCheerioRouter();

/** 列表页 URL 特征：查询参数含 a=dir；其余（.jhtml）一律按详情页处理 */
const LIST_URL_RE = /a=dir/;

let _pushed = 0;
let _limit = Infinity;
let _endPage = 1;
let _state = null; // 增量采集状态（启用时非 null）

/** 列表页：提取详情链接（增量过滤）+ 下一页入队 */
async function handleList({ $, request, enqueueLinks, log }) {
  // 注意：不指定 globs/regexps 时 crawlee 默认 strategy 是 SameHostname，
  // 会过滤掉 zzrs.zhengzhou.gov.cn（同一政府网站的另一个子域）的链接，必须显式 all
  const hrefs = [];
  $('ul.page-list > a.list_item_pubinfo_a').each((_, el) => {
    const href = $(el).attr('href');
    if (href) hrefs.push(new URL(href, request.url).href);
  });

  const filtered = _state ? _state.filter(hrefs) : hrefs;
  const result = await enqueueLinks({ urls: filtered, strategy: 'all' });
  log.info(`列表页 ${request.url} → 抓取 ${hrefs.length} 条，入队 ${result.processedRequests.length} 条（增量过滤 ${hrefs.length - filtered.length}）`);

  // 下一页（受 endPage 限制），URL 由 page 参数确定性生成
  const pageNo = Number.parseInt(new URL(request.url).searchParams.get('page') || '1', 10) || 1;
  if (_pushed < _limit && pageNo < _endPage) {
    const nextUrl = buildListUrl(pageNo + 1);
    const { processedRequests } = await enqueueLinks({ urls: [nextUrl], strategy: 'all' });
    if (processedRequests.length) {
      log.info(`下一页 → 入队 ${nextUrl}`);
    }
  }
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
    agency: data.agency,
    keywords: data.keywords,
    docDate: data.docDate,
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
  const endPage = input.endPage ?? 5;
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
    name: '郑州市人社局-政务公开·新闻发布',
    startPage, endPage, maxItems, maxConcurrency, incremental,
    scraped: _pushed,
    crawledAt: new Date().toISOString(),
  });

  const runNo = await bumpRunCounter();
  log.info(`运行完成 #${runNo}，共采集 ${_pushed} 条`);
});
