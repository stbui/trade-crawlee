/**
 * 永州市医保局 — 通知公告采集器
 *
 * Crawlee v3 CheerioCrawler 框架实现
 * - 路由: list → 提取详情链接 / detail → 提取元数据与正文
 * - 自动并发控制 / Session 管理 / 重试 / 去重
 *
 * 采集目标: https://ybj.yzcity.gov.cn/ybj/0201/zwgk_right.shtml
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import { CheerioCrawler, createCheerioRouter, log } from 'crawlee';

// ================================================================
// 站点配置
// ================================================================

const BASE = 'https://ybj.yzcity.gov.cn';
const LIST_PATH = '/ybj/0201/zwgk_right';

function buildListUrl(page) {
  return page === 1
    ? `${BASE}${LIST_PATH}.shtml`
    : `${BASE}${LIST_PATH}_${page}.shtml`;
}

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

/** 净化正文 HTML：移除脚本样式 / data-* 属性 / Office 命名空间标签 */
function sanitizeBody($container) {
  if (!$container || !$container.length) return '';

  const $clone = $container.clone();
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

  return {
    pubDate,
    title,
    source: extractMeta($, '发文机关'),
    content: sanitizeBody(contentEl),
    crawledAt: new Date().toISOString(),
    url,
  };
}

// ================================================================
// 路由
// ================================================================

const router = createCheerioRouter();

let _pushed = 0;
let _limit = Infinity;

router.addHandler('list', async ({ enqueueLinks, log }) => {
  if (_pushed >= _limit) return;
  const result = await enqueueLinks({
    selector: 'ul.xbnewlists li a',
    label: 'detail',
  });
  log.info(`列表页: 入队 ${result.processedRequests.length} 条详情链接`);
});

router.addHandler('detail', async ({ $, request, log }) => {
  // 原子递增 — 在 await 之前完成，杜绝并发越界
  const data = parseDetail($, request.url);
  if (_pushed >= _limit) return;
  const idx = _pushed;
  _pushed = idx + 1;

  await ActorKit.pushData(data);
  log.info(`✓ [${idx + 1}/${_limit}] ${data.title.slice(0, 40)}`);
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

  log.info(`采集配置: pages=[${startPage}..${endPage}] maxItems=${maxItems} concurrency=${maxConcurrency}`);

  _limit = maxItems;

  // 种子请求: 列表页
  const initialRequests = [];
  for (let page = startPage; page <= endPage; page++) {
    initialRequests.push({
      url: buildListUrl(page),
      userData: { label: 'list' },
    });
  }
  log.info(`种子请求: ${initialRequests.length} 个列表页`);

  // 爬虫
  const crawler = new CheerioCrawler({
    requestHandler: router,
    maxConcurrency,
    maxRequestsPerCrawl: (maxItems + initialRequests.length) * 2,
    maxRequestRetries: 3,
    retryOnBlocked: true,
    useSessionPool: true,
    sessionPoolOptions: {
      maxPoolSize: 10,
      sessionOptions: { maxUsageCount: 50 },
    },
    requestHandlerTimeoutSecs: 30,
  });

  await crawler.run(initialRequests);

  // KV Store 统计
  await ActorKit.setValue('crawl:summary', JSON.stringify({
    name: '永州市医保局-通知公告',
    startPage, endPage, maxItems, maxConcurrency,
    crawledAt: new Date().toISOString(),
  }, null, 2));

  // 运行计数
  const { value: n, update } = await ActorKit.useState('runCounter', 0);
  await update((n || 0) + 1);
  log.info(`运行完成 #${(n || 0) + 1}`);
});
