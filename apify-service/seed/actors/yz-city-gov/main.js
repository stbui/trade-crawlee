/**
 * 扬州市医疗保障局 — 信息公开采集器
 *
 * 采集 https://ybj.yzcity.gov.cn/ybj/0201/zwgk_right.shtml 的
 * 通知公告列表与详情内容。
 *
 * 通信协议：通过 Actor SDK（HTTP API）推送数据到 Dataset
 *          通过 Actor.info/warn/error 输出日志
 * 运行环境：Node.js ESM，依赖 axios + cheerio
 */

import axios from 'axios';
import * as cheerio from 'cheerio';
import { Actor } from '../sdk/actor-kit.mjs';

// ==================== 配置 ====================

/** 站点基础 URL */
const BASE_URL = 'https://ybj.yzcity.gov.cn';

/** 默认列表页 URL */
const DEFAULT_LIST_URL = '/ybj/0201/zwgk_right.shtml';

const config = {
  listUrl: Actor.input.listUrl || DEFAULT_LIST_URL,
  startPage: Actor.input.startPage || 1,
  endPage: Actor.input.endPage || 1,
  maxItems: Actor.input.maxItems || 50,
  detailDelay: Actor.input.detailDelay || 800,       // 详情页请求间隔(ms)
  listDelay: Actor.input.listDelay || 1200,           // 列表页请求间隔(ms)
  timeout: Actor.input.timeout || 30000,              // 请求超时(ms)
};

/** 采集统计 */
const stats = { totalListItems: 0, scrapedDetails: 0, failedDetails: 0 };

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

/** 安全获取页面 HTML，支持编码检测 */
async function fetchHtml(url) {
  const resp = await http.get(url, { responseType: 'arraybuffer' });
  const buffer = Buffer.from(resp.data);

  // 尝试从 Content-Type 或 HTML meta 检测编码
  const contentType = resp.headers['content-type'] || '';
  const charsetMatch = contentType.match(/charset\s*=\s*([^\s;]+)/i);
  let encoding = 'utf-8';

  if (charsetMatch) {
    const c = charsetMatch[1].toLowerCase().replace(/["']/g, '');
    if (c !== 'utf-8' && c !== 'utf8') encoding = c;
  } else {
    // 从 HTML meta 检测编码
    const sample = buffer.slice(0, 2000).toString('ascii').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
    const metaMatch = sample.match(/<meta[^>]*charset\s*=\s*["']?\s*([^"'>\s]+)/i);
    if (metaMatch) {
      const c = metaMatch[1].toLowerCase().replace(/["']/g, '');
      if (c !== 'utf-8' && c !== 'utf8') encoding = c;
    }
  }

  let html;
  if (encoding === 'utf-8' || encoding === 'utf8') {
    html = buffer.toString('utf-8');
  } else {
    // 非 UTF-8 编码（如 GBK）需要使用 iconv-lite
    try {
      const iconv = await import('iconv-lite');
      html = iconv.decode(buffer, encoding);
    } catch {
      console.log('[warn] iconv-lite 不可用，使用 UTF-8 回退解码');
      html = buffer.toString('utf-8');
    }
  }

  return cheerio.load(html);
}

// ==================== 列表页解析 ====================

/**
 * 解析列表页，提取文章条目
 * 目标站点结构：
 *   <ul class="xbnewlists">
 *     <li><a href="..." title="完整标题">截断标题</a><span class="time">2026-07-27</span></li>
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

/**
 * 构建分页 URL
 * 目标站点规律：
 *   第 1 页：zwgk_right.shtml
 *   第 N 页：zwgk_right_N.shtml
 */
function buildPageUrl(baseUrl, page) {
  if (page <= 1) return baseUrl;

  // 匹配文件名前的路径，如 /ybj/0201/zwgk_right.shtml
  const match = baseUrl.match(/^(.*\/)([^/]+?)(\.\w+)$/);
  if (match) {
    return `${match[1]}${match[2]}_${page}${match[3]}`;
  }

  // 如果 URL 本身已有查询参数，追加 page 参数
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}page=${page}`;
}

// ==================== 详情页解析 ====================

/**
 * 解析详情页，提取完整文章信息
 * 目标站点结构：
 *   - 标题: <UCAPTITLE>内容</UCAPTITLE> 或 <meta name="ArticleTitle" content="...">
 *   - 日期: <meta name="PubDate" content="2026-07-27 10:30:23">
 *   - 来源: <meta name="ContentSource" content="..."> 或 <span id='source'>...</span>
 *   - 正文: <UCAPCONTENT>...</UCAPCONTENT>
 *   - 索引号: 表格中的索引号字段
 */
function parseDetailPage($, url) {
  const result = {
    title: '',
    publishDate: '',
    source: '',
    content: '',
    summary: '',
    indexNumber: '',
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
    result.publishDate = extractDate(metaPubDate) || metaPubDate.trim();
  }
  // 回退：PUBLISHTIME 标签
  if (!result.publishDate) {
    const pubTime = $('PUBLISHTIME').first().text().trim();
    if (pubTime) result.publishDate = extractDate(pubTime) || pubTime;
  }
  // 再回退：常见日期选择器
  if (!result.publishDate) {
    const dateSelectors = [
      '.publish-date', '.article-date', '.detail-date', '.news-date',
      '.time', '.date', '.bt_date', '.info-time', '.source-time',
    ];
    for (const sel of dateSelectors) {
      const text = $(sel).first().text().trim();
      if (text) {
        result.publishDate = extractDate(text) || text;
        if (result.publishDate) break;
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

  // — 索引号 —
  const strongTags = $('strong');
  strongTags.each((_, el) => {
    if ($(el).text().includes('索引号')) {
      const td = $(el).closest('tr').find('td').eq(1);
      if (td.length) result.indexNumber = td.text().trim();
    }
    if ($(el).text().includes('分类')) {
      const td = $(el).closest('tr').find('td').eq(3);
      if (td.length) result.category = td.text().trim();
    }
    if ($(el).text().includes('发文机关') || $(el).text().includes('部门')) {
      const td = $(el).closest('tr').find('td').eq(1);
      if (td.length) result.department = td.text().trim();
    }
  });

  return result;
}

// ==================== 主流程 ====================

async function main() {
  Actor.info(`扬州市医疗保障局信息公开采集器启动`);
  Actor.info(`配置: 第 ${config.startPage}-${config.endPage} 页, 最多 ${config.maxItems} 条`);
  Actor.info(`列表页: ${resolveUrl(config.listUrl)}`);

  // 遍历列表页
  for (let page = config.startPage; page <= config.endPage; page++) {
    if (stats.scrapedDetails >= config.maxItems) {
      Actor.info(`已达最大采集条数 (${config.maxItems})，停止`);
      break;
    }

    const pageUrl = buildPageUrl(resolveUrl(config.listUrl), page);
    Actor.info(`▌列表页 ${page}: ${pageUrl}`);

    let $;
    try {
      $ = await fetchHtml(pageUrl);
    } catch (err) {
      Actor.error(`列表页 ${page} 请求失败: ${err.message}`);
      continue;
    }

    // 解析列表
    const articles = parseListPage($);
    stats.totalListItems += articles.length;
    Actor.info(`列表页 ${page} 解析到 ${articles.length} 条 (累计 ${stats.totalListItems})`);

    if (articles.length === 0) {
      Actor.warn(`列表页 ${page} 无有效条目，可能已达末页`);
      break;
    }

    // 遍历详情页
    for (const article of articles) {
      if (stats.scrapedDetails >= config.maxItems) break;

      // 请求间隔，避免触发反爬
      await sleep(config.detailDelay);

      try {
        const detail$ = await fetchHtml(article.url);
        const detail = parseDetailPage(detail$, article.url);

        // 补充列表页已有信息
        if (!detail.title) detail.title = article.title;
        if (!detail.publishDate) detail.publishDate = article.date;

        // 构造输出数据，通过 HTTP API 推送到 Dataset
        await Actor.push_data({
          title: detail.title,
          publishDate: detail.publishDate,
          source: detail.source,
          content: detail.content,
          summary: detail.summary,
          indexNumber: detail.indexNumber,
          category: detail.category,
          department: detail.department,
          sourceUrl: article.url,
          listPage: pageUrl,
          scrapedAt: new Date().toISOString(),
        });
        stats.scrapedDetails++;

        Actor.info(`  ✓ [${stats.scrapedDetails}] ${truncate(detail.title, 40)}`);
      } catch (err) {
        stats.failedDetails++;
        Actor.error(`  ✗ 详情页失败: ${article.url} — ${err.message}`);
      }
    }

    // 页间间隔
    if (page < config.endPage && stats.scrapedDetails < config.maxItems) {
      await sleep(config.listDelay);
    }
  }

  // 输出采集报告
  Actor.info(`═══════════════════════════════════`);
  Actor.info(`  采集完成`);
  Actor.info(`  列表条目: ${stats.totalListItems}`);
  Actor.info(`  采集成功: ${stats.scrapedDetails}`);
  Actor.info(`  采集失败: ${stats.failedDetails}`);
  Actor.info(`═══════════════════════════════════`);
}

/** 截断字符串 */
function truncate(str, maxLen) {
  if (!str || str.length <= maxLen) return str || '';
  return str.substring(0, maxLen) + '…';
}

// ==================== 启动 ====================

main().catch(err => {
  Actor.error(`采集器异常终止: ${err.message}`);
  process.exit(1);
});
