import { Actor, Dataset, log } from 'apify';
/**
 * 通用网站采集器 — 配置驱动，适用于列表页 + 详情页结构的网站
 *
 * 使用方式：
 * 1. 修改下方 SITE_CONFIG 中的选择器和 URL 规则即可适配不同网站
 * 2. 或在 Actor 输入中传入 config 字段覆盖默认配置
 *
 * 输出字段：标题 / 内容 / 时间 / 来源 / 网址（增量采集，已采集 URL 持久化到 actor 级 KV）
 */
import * as cheerio from 'cheerio';
import {
  detectCharset, decodeBuffer, plainText,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from './utils.mjs';

// ================================================================
// 网站配置 — 修改此处即可适配不同网站
// ================================================================
const SITE_CONFIG = {
  name: '湖南省统计局-通知公告',
  baseUrl: 'http://tjj.hunan.gov.cn',

  /** 列表页配置 */
  listPage: {
    url: '/hntj/xxgk/tzgg/index.html',

    /** 分页规则，支持三种模式：
     *  - pattern:  用 {{page}} 占位，如 /list/index_{{page}}.html
     *  - param:    用查询参数，如 /list/index.html?page={{page}}
     *  - function: 自定义函数（见下方 paginationFn）
     */
    pagination: {
      type: 'pattern',                 // 'pattern' | 'param' | 'function'
      pattern: '/hntj/xxgk/tzgg/index_{{page}}.html',
      startPage: 1,
      endPage: 2,
    },

    /** 采集数量限制 */
    maxItems: 30,

    /** 列表页文章链接提取规则 */
    items: {
      selector: 'ul.list_gkzd_content li',
      link: { selector: 'a', attr: 'href' },
      title: { selector: 'a', attr: 'title', fallback: 'text' }, // 优先取 title 属性，没有则取文本
      time: { selector: 'span', attr: 'text' },                  // attr: 'text' 表示取文本内容
    },
  },

  /** 详情页字段提取配置 */
  detailPage: {
    title: [
      { selector: 'meta[name="ArticleTitle"]', attr: 'content' },
      { selector: 'meta[name="title"]', attr: 'content' },
      { selector: 'h1', attr: 'text' },
    ],
    time: [
      { selector: 'meta[name="Pubdate"]', attr: 'content' },
      { selector: 'meta[name="PubDate"]', attr: 'content' },
      { selector: 'meta[name="publishdate"]', attr: 'content' },
      { selector: 'span.date', attr: 'text' },
    ],
    source: [
      { selector: 'meta[name="ContentSource"]', attr: 'content' },
      { selector: 'meta[name="source"]', attr: 'content' },
      { selector: '.source', attr: 'text' },
    ],
    content: [
      {
        selector: 'div#d_article',    // 正文容器
        type: 'html',                 // 'html' | 'text' | 'append-all'
        removeSelectors: [            // 需要移除的干扰元素
          'script', 'style', '.btn', '.share', '.print',
        ],
      },
      {
        selector: '.article-content',
        type: 'html',
        removeSelectors: ['script', 'style'],
      },
      {
        selector: '.content',
        type: 'html',
        removeSelectors: ['script', 'style'],
      },
    ],
  },
};


// ================================================================
// 通用工具函数
// ================================================================

/** 获取页面 HTML（编码检测/解码走 SDK 公共层，兼容 GBK 老站） */
async function fetchHtml(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} — ${url}`);
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const charset = detectCharset(bytes, resp.headers.get('content-type') || '');
  return await decodeBuffer(bytes, charset);
}

/** 安全获取元素属性或文本 */
function extractAttr($el, attr) {
  if (attr === 'text') return $el.text().trim();
  if (attr === 'html') return $el.html()?.trim() || '';
  return $el.attr(attr)?.trim() || '';
}

/** 按配置列表依次尝试提取，返回第一个非空值 */
function extractField($, rules) {
  for (const rule of rules) {
    const $el = $(rule.selector);
    if (!$el.length) continue;
    const val = extractAttr($el.first(), rule.attr);
    if (val) return val;
  }
  return '';
}

/** 提取正文 HTML（支持移除干扰元素） */
function extractContent($, rules) {
  for (const rule of rules) {
    const $el = $(rule.selector);
    if (!$el.length) continue;

    const $clone = $el.first().clone();

    // 移除干扰元素
    if (rule.removeSelectors?.length) {
      $clone.find(rule.removeSelectors.join(',')).remove();
    }

    if (rule.type === 'text') {
      return $clone.text().replace(/\s+/g, ' ').trim();
    }

    // type: 'html' — 返回洁净 HTML
    return $clone.html()?.trim() || '';
  }
  return '';
}


// ================================================================
// 列表页解析 — 通用
// ================================================================

/** 生成分页 URL（配置驱动，支持 pattern/param/function 三种模式） */
function buildPageUrl(baseUrl, page) {
  const cfg = SITE_CONFIG.listPage.pagination;
  const firstUrl = baseUrl + SITE_CONFIG.listPage.url;

  if (page === cfg.startPage) return firstUrl;

  switch (cfg.type) {
    case 'pattern':
      return baseUrl + cfg.pattern.replace('{{page}}', String(page));
    case 'param': {
      const [path, qs] = firstUrl.split('?');
      const params = new URLSearchParams(qs || '');
      params.set(cfg.paramName || 'page', String(page));
      return path + '?' + params.toString();
    }
    case 'function':
      // 自定义分页函数 — 在 input 中传入 paginationFn
      throw new Error('function 类型分页需通过 input.paginationFn 自定义');
    default:
      return firstUrl;
  }
}

/** 解析列表页，提取文章链接列表 */
function parseListPage(html, config) {
  const $ = cheerio.load(html);
  const items = [];

  $(config.items.selector).each((_, el) => {
    const $el = $(el);

    // 提取链接 URL
    const $link = $el.find(config.items.link.selector);
    const href = $link.attr(config.items.link.attr);
    if (!href) return;

    // 提取标题
    const $titleEl = $el.find(config.items.title.selector);
    let title = '';
    if (config.items.title.attr !== 'text' && config.items.title.attr !== 'html') {
      title = $titleEl.attr(config.items.title.attr) || '';
    }
    if (!title) {
      title = config.items.title.fallback === 'text'
        ? $titleEl.text().trim()
        : $titleEl.html()?.trim() || '';
    }

    // 提取时间
    const $timeEl = $el.find(config.items.time.selector);
    const time = extractAttr($timeEl.first(), config.items.time.attr);

    items.push({
      url: href.startsWith('http') ? href : SITE_CONFIG.baseUrl + href,
      title,
      time,
    });
  });

  return items;
}


// ================================================================
// 主入口
// ================================================================

await Actor.main(async () => {
  const input = (await Actor.getInput()) || {};

  // 合并用户输入覆盖
  const config = deepMerge(SITE_CONFIG, input.config || {});
  const startPage = input.startPage ?? config.listPage.pagination.startPage;
  const endPage = input.endPage ?? config.listPage.pagination.endPage;
  const maxItems = input.maxItems ?? config.listPage.maxItems;
  const incremental = input.incremental ?? true;

  log.info('站点: %s', config.name);
  log.info('采集配置: startPage=%d, endPage=%d, maxItems=%d, incremental=%s', startPage, endPage, maxItems, incremental);

  // 增量采集状态（actor 级 KV 持久化，跨运行保持）
  let state = null;
  if (incremental) {
    state = await createIncrementalState('crawled:urls', { enabled: true });
    log.info('增量采集已开启，历史已采集 %d 条', state.size());
  }

  // ============================================================
  // 打开请求队列 — 详情页 URL 将入队并标记处理状态
  // ============================================================
  const requestQueue = await Actor.openRequestQueue('detail-pages');
  log.info('请求队列已就绪: %s', requestQueue.id);

  let totalPushed = 0;
  const crawlStartTime = new Date().toISOString();
  const processedUrls = [];
  const failedUrls = [];
  let filteredCount = 0;

  try {
    // ============================================================
    // 遍历列表分页
    // ============================================================
    for (let page = startPage; page <= endPage; page++) {
      if (totalPushed >= maxItems) {
        log.info('已达最大采集数 %d，停止', maxItems);
        break;
      }

      const listUrl = buildPageUrl(config.baseUrl, page);
      log.info('列表页: %s', listUrl);

      let listHtml;
      try {
        listHtml = await fetchHtml(listUrl);
      } catch (err) {
        log.warning('  列表页获取失败: %s', err.message);
        continue;
      }

      const links = parseListPage(listHtml, config.listPage);
      const fresh = state ? links.filter((l) => !state.has(l.url)) : links;
      filteredCount += links.length - fresh.length;
      log.info('  发现 %d 条，增量过滤 %d 条', links.length, links.length - fresh.length);

      // ============================================================
      // 抓取详情页 — 通过请求队列管理 URL 处理状态
      // ============================================================
      for (const link of fresh) {
        if (totalPushed >= maxItems) break;

        // 将详情页 URL 添加到请求队列（幂等，重复 uniqueKey 自动跳过）
        const queueRequest = await requestQueue.addRequest({
          url: link.url,
          uniqueKey: link.url,
        });

        try {
          const detailHtml = await fetchHtml(link.url);
          const $ = cheerio.load(detailHtml);

          // 通用字段提取（时间统一为 pubDate）
          const title = extractField($, config.detailPage.title) || link.title;
          const pubDate = extractField($, config.detailPage.time) || link.time;
          const source = extractField($, config.detailPage.source) || '';
          const content = extractContent($, config.detailPage.content);
          const summary = content ? plainText($, content, 200) : '';

          // pushData 返回 false 视为失败（走 catch 回收请求，不虚增计数）
          await Dataset.pushData({
            title,      // 标题
            content,    // 内容
            pubDate,    // 发布时间
            source,     // 来源
            summary,    // 摘要
            url: link.url, // 网址
            crawledAt: new Date().toISOString(),
          });
          

          // 标记队列请求为已处理
          if (queueRequest && queueRequest.id) {
            await requestQueue.markRequestHandled(queueRequest);
          }

          totalPushed++;
          processedUrls.push(link.url);
          if (state) state.add(link.url);
          log.info('  ✓ [%d] %s', totalPushed, title.slice(0, 40));
        } catch (err) {
          // 处理失败时回收请求，以便后续重新处理
          if (queueRequest && queueRequest.id) {
            await requestQueue.reclaimRequest(queueRequest);
          }
          failedUrls.push(link.url);
          log.warning('  ✗ 采集失败: %s — %s', link.url.slice(-40), err?.message || String(err));
        }
      }
    }
  } finally {
    // 无论成功失败都落盘增量状态
    if (state) await state.flush();
  }

  // ============================================================
  // 保存采集统计到 KV Store + 运行计数（actor 级持久）
  // ============================================================
  const crawlEndTime = new Date().toISOString();
  const crawlSummary = {
    configName: config.name,
    totalPushed,
    startPage,
    endPage,
    maxItems,
    incremental,
    processedCount: processedUrls.length,
    failedCount: failedUrls.length,
    filteredCount,
    crawlStartTime,
    crawlEndTime,
  };
  await saveCrawlSummary(crawlSummary);

  const runNo = await bumpRunCounter();
  log.info('运行次数: #%d', runNo);

  // 查看队列最终状态
  const queueInfo = await requestQueue.getInfo();
  if (queueInfo) {
    log.info('请求队列最终状态: total=%d, pending=%d, handled=%d',
      queueInfo.total || 0, queueInfo.pending || 0, queueInfo.handled || 0);
  }

  log.info('采集完成，共推送 %d 条', totalPushed);
  await Actor.setValue('OUTPUT', { items: totalPushed, failed: failedUrls.length });
});


// ================================================================
// 深度合并工具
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
