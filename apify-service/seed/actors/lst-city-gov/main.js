/**
 * 冷水滩区人民政府 — 政府采购公告采集器
 *
 * 采集 http://www.lst.gov.cn/lst/ggzyjy/xbqxzwgk_right.shtml 的
 * 政府采购公告列表与详情内容。
 *
 * 通信协议：通过 Actor SDK（HTTP API）推送数据到 Dataset
 *          通过 ActorKit.log.info/warn/error 输出日志
 * 运行环境：Node.js ESM，依赖 axios + cheerio
 * 编码处理/分页构建/正文净化/增量状态来自 SDK 公共层 crawlee-utils
 */

import axios from 'axios';
import * as cheerio from 'cheerio';
import { ActorKit as Actor } from '../sdk/actor-kit.mjs';
import {
  detectCharset, decodeBuffer, buildPageUrl,
  saveCrawlSummary, bumpRunCounter, createIncrementalState,
} from '../sdk/crawlee-utils.mjs';

// ==================== 配置 ====================

/** 站点基础 URL */
const BASE_URL = 'http://www.lst.gov.cn';

/** 默认列表页 URL（冷水滩区-政府采购栏目） */
const DEFAULT_LIST_URL = '/lst/ggzyjy/xbqxzwgk_right.shtml';

const input = Actor.getInput();

const config = {
  listUrl: input.listUrl || DEFAULT_LIST_URL,
  startPage: input.startPage || 1,
  endPage: input.endPage || 4,           // 该栏目共 4 页（54 条）
  maxItems: input.maxItems || 100,
  detailDelay: input.detailDelay || 800,       // 详情页请求间隔(ms)
  listDelay: input.listDelay || 1200,           // 列表页请求间隔(ms)
  timeout: input.timeout || 30000,              // 请求超时(ms)
  incremental: input.incremental ?? true,       // 增量采集（跳过已采集 URL）
};

/** 采集统计 */
const stats = { totalListItems: 0, scrapedDetails: 0, failedDetails: 0 };

/** 增量状态（启用时非 null） */
let _state = null;

// ==================== HTTP 客户端 ====================

const http = axios.create({
  timeout: config.timeout,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9',
  },
});

// ==================== 工具函数 ====================

/** 休眠 */
function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/** 解析相对 URL 为绝对 URL */
function resolveUrl(href) {
  if (!href) return '';
  if (href.startsWith('http://') || href.startsWith('https://')) return href;
  const base = href.startsWith('/') ? BASE_URL : `${BASE_URL}/`;
  return `${base.replace(/\/+$/, '')}/${href.replace(/^\/+/, '')}`;
}

/** 提取字符串中的日期（兼容多种格式） */
function extractDate(text) {
  if (!text) return '';
  const match = text.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
  return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : '';
}

/** 安全获取页面 HTML（编码检测/解码走 SDK 公共层，兼容 GBK 老站） */
async function fetchHtml(url) {
  const resp = await http.get(url, { responseType: 'arraybuffer' });
  const buffer = Buffer.from(resp.data);
  const charset = detectCharset(buffer, resp.headers['content-type'] || '');
  let html;
  try {
    html = await decodeBuffer(buffer, charset);
  } catch {
    Actor.log.warn('解码失败，使用 UTF-8 回退');
    html = buffer.toString('utf-8');
  }
  return cheerio.load(html);
}

// ==================== 列表页解析 ====================

/**
 * 解析列表页，提取文章条目
 * 目标站点结构：
 *   <ul class="xbnewlists">
 *     <li><a href="..." title="完整标题">截断标题</a><span class="time">2026-05-21</span></li>
 *   </ul>
 */
function parseListPage($) {
  const articles = [];

  // 策略 1：目标站点的 xbnewlists 列表
  $('ul.xbnewlists li').each((_, el) => {
    const $el = $(el);
    const $link = $el.find('a').first();
    const href = $link.attr('href');
    const title = $link.attr('title') || $link.text().trim();
    const dateText = $el.find('span.time').first().text().trim();

    if (!href || !title) return;

    articles.push({
      title,
      url: resolveUrl(href),
      date: extractDate(dateText),
    });
  });

  // 策略 2：通用表格型列表（政府网站常见）
  if (articles.length === 0) {
    $('table tr').each((_, el) => {
      const $el = $(el);
      const $link = $el.find('a[href]').first();
      const href = $link.attr('href');
      const title = $link.attr('title') || $link.text().trim();
      const dateText = $el.find('td:last, .date, .time').first().text().trim();

      if (!href || !title || title.length < 4) return;
      if (href === '#' || href.startsWith('javascript:')) return;

      articles.push({
        title,
        url: resolveUrl(href),
        date: extractDate(dateText),
      });
    });
  }

  // 策略 3：通用 ul/li 列表
  if (articles.length === 0) {
    $('ul li, .list li, .news-list li').each((_, el) => {
      const $el = $(el);
      const $link = $el.find('a[href]').first();
      const href = $link.attr('href');
      const title = $link.attr('title') || $link.text().trim();
      const dateText = $el.find('span, .date, .time').first().text().trim();

      if (!href || !title || title.length < 4) return;
      if (href === '#' || href.startsWith('javascript:')) return;

      articles.push({
        title,
        url: resolveUrl(href),
        date: extractDate(dateText),
      });
    });
  }

  return articles;
}

// ==================== 详情页解析 ====================

/**
 * 解析详情页，提取完整文章信息
 * 目标站点结构：
 *   - 标题: <UCAPTITLE>内容</UCAPTITLE> 或 <meta name="ArticleTitle" content="...">
 *   - 日期: <meta name="PubDate" content="2026-06-10 20:29:27">
 *   - 来源: <meta name="ContentSource" content="永州市冷水滩区农业农村局">
 *   - 正文: <UCAPCONTENT>...</UCAPCONTENT>
 */
function parseDetailPage($, url) {
  const result = {
    title: '',
    pubDate: '',
    source: '',
    content: '',
    summary: '',
    category: '',
    department: '',
  };

  // — 标题 —
  // 优先从 UCAPTITLE 标签提取
  const ucapTitle = $('UCAPTITLE').first().text().trim();
  if (ucapTitle) {
    result.title = ucapTitle;
  } else {
    // 回退：meta ArticleTitle
    const metaTitle = $('meta[name="ArticleTitle"]').attr('content');
    if (metaTitle) result.title = metaTitle.trim();
  }
  // 再回退：h1 标签
  if (!result.title) {
    result.title = $('h1').first().text().trim();
  }

  // — 发布日期 —
  const metaPubDate = $('meta[name="PubDate"]').attr('content');
  if (metaPubDate) {
    result.pubDate = extractDate(metaPubDate) || metaPubDate.trim();
  }
  // 回退：PUBLISHTIME 标签
  if (!result.pubDate) {
    const pubTime = $('PUBLISHTIME').first().text().trim();
    if (pubTime) result.pubDate = extractDate(pubTime) || pubTime;
  }
  // 再回退：常见日期选择器
  if (!result.pubDate) {
    const dateSelectors = [
      '.publish-date', '.article-date', '.detail-date', '.news-date',
      '.time', '.date', '.bt_date', '.info-time', '.source-time',
    ];
    for (const sel of dateSelectors) {
      const text = $(sel).first().text().trim();
      if (text) {
        result.pubDate = extractDate(text) || text;
        if (result.pubDate) break;
      }
    }
  }

  // — 来源 —
  const metaSource = $('meta[name="ContentSource"]').attr('content');
  if (metaSource) {
    result.source = metaSource.trim();
  } else {
    const sourceText = $('#source').first().text().trim();
    if (sourceText) result.source = sourceText;
  }

  // — 正文内容（原样 HTML 提取） —
  const ucapContent = $('UCAPCONTENT');
  if (ucapContent.length) {
    // 提取 UCAPCONTENT 内的原始 HTML，保留全部标签和格式
    result.content = ucapContent.html()?.trim() || '';
  }

  // 回退：常见正文选择器（也返回原始 HTML）
  if (!result.content) {
    const contentSelectors = [
      '#content', '.content', '.article-content', '.detail-content',
      '.main-content', '.text-content', '.news-content', '.article',
      '.TRS_Editor', '.TRS_PreAppend', '#UCAP-CONTENT',
      '.bt_content', '.show_content', '.info-content', '#zoom',
    ];
    for (const sel of contentSelectors) {
      const html = $(sel).html()?.trim();
      if (html && html.length > 50) {
        result.content = html;
        break;
      }
    }
  }

  // 极简回退：body 文本（纯文本，无结构可用时）
  if (!result.content || result.content.length < 20) {
    const bodyText = $('body').text().trim().replace(/\s+/g, ' ');
    if (bodyText.length > 100) {
      result.content = bodyText.substring(0, 10000);
    }
  }

  // — 摘要（取纯文本前 200 字，去除 HTML 标签） —
  if (result.content) {
    const plainText = result.content.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    result.summary = plainText.substring(0, 200);
  }

  return result;
}

// ==================== 主流程 ====================

async function main() {
  Actor.log.info('冷水滩区人民政府政府采购公告采集器启动');
  Actor.log.info(`配置: 第 ${config.startPage}-${config.endPage} 页, 最多 ${config.maxItems} 条, 增量=${config.incremental}`);
  Actor.log.info(`列表页: ${resolveUrl(config.listUrl)}`);

  // 增量采集状态（actor 级 KV 持久化，跨运行保持）
  if (config.incremental) {
    _state = await createIncrementalState('crawled:urls', { enabled: true });
    Actor.log.info(`增量采集已开启，历史已采集 ${_state.size()} 条`);
  }

  try {
    // 遍历列表页
    for (let page = config.startPage; page <= config.endPage; page++) {
      if (stats.scrapedDetails >= config.maxItems) {
        Actor.log.info(`已达最大采集条数 (${config.maxItems})，停止`);
        break;
      }

      const pageUrl = buildPageUrl(resolveUrl(config.listUrl), page, { mode: 'suffix' });
      Actor.log.info(`▌列表页 ${page}: ${pageUrl}`);

      let $;
      try {
        $ = await fetchHtml(pageUrl);
      } catch (err) {
        Actor.log.error(`列表页 ${page} 请求失败: ${err.message}`);
        continue;
      }

      // 解析列表 + 增量过滤
      const articles = parseListPage($);
      stats.totalListItems += articles.length;
      const fresh = _state ? articles.filter((a) => !_state.has(a.url)) : articles;
      Actor.log.info(`列表页 ${page} 解析到 ${articles.length} 条 (累计 ${stats.totalListItems})，增量过滤 ${articles.length - fresh.length} 条`);

      if (fresh.length === 0) {
        if (articles.length > 0) {
          Actor.log.info(`列表页 ${page} 全部已采集，跳过`);
          continue;
        }
        Actor.log.warn(`列表页 ${page} 无有效条目，可能已达末页`);
        break;
      }

      // 遍历详情页
      for (const article of fresh) {
        if (stats.scrapedDetails >= config.maxItems) break;

        // 请求间隔，避免触发反爬
        await sleep(config.detailDelay);

        try {
          const detail$ = await fetchHtml(article.url);
          const detail = parseDetailPage(detail$, article.url);

          // 补充列表页已有信息
          if (!detail.title) detail.title = article.title;
          if (!detail.pubDate) detail.pubDate = article.date;

          // 构造输出数据，通过 HTTP API 推送到 Dataset（检查返回值，失败计入 failedDetails）
          const ok = await Actor.pushData({
            title: detail.title,
            pubDate: detail.pubDate,
            source: detail.source,
            content: detail.content,
            summary: detail.summary,
            category: detail.category,
            department: detail.department,
            url: article.url,
            listPage: pageUrl,
            crawledAt: new Date().toISOString(),
          });

          if (ok) {
            stats.scrapedDetails++;
            if (_state) _state.add(article.url);
            Actor.log.info(`  ✓ [${stats.scrapedDetails}] ${truncate(detail.title, 40)}`);
          } else {
            stats.failedDetails++;
            Actor.log.warn(`  ✗ 数据推送失败: ${article.url}`);
          }
        } catch (err) {
          stats.failedDetails++;
          Actor.log.error(`  ✗ 详情页失败: ${article.url} — ${err.message}`);
        }
      }

      // 页间间隔
      if (page < config.endPage && stats.scrapedDetails < config.maxItems) {
        await sleep(config.listDelay);
      }
    }
  } finally {
    // 无论成功失败都落盘增量状态
    if (_state) await _state.flush();
  }

  // 输出采集报告
  Actor.log.info('═══════════════════════════════════');
  Actor.log.info('  采集完成');
  Actor.log.info(`  列表条目: ${stats.totalListItems}`);
  Actor.log.info(`  采集成功: ${stats.scrapedDetails}`);
  Actor.log.info(`  采集失败: ${stats.failedDetails}`);
  Actor.log.info('═══════════════════════════════════');

  // 统计 + 运行计数（actor 级持久）
  await saveCrawlSummary({
    name: '冷水滩区政府采购公告采集',
    config,
    totalListItems: stats.totalListItems,
    scraped: stats.scrapedDetails,
    failed: stats.failedDetails,
    crawledAt: new Date().toISOString(),
  });
  const runNo = await bumpRunCounter();
  Actor.log.info(`运行完成 #${runNo}`);
}

/** 截断字符串 */
function truncate(str, maxLen) {
  if (!str || str.length <= maxLen) return str || '';
  return str.substring(0, maxLen) + '…';
}

// ==================== 启动 ====================

main().catch(err => {
  Actor.log.error(`采集器异常终止: ${err.message}`);
  process.exit(1);
});
