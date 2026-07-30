/**
 * 永州市医保局 — 通知公告采集器
 *
 * 基于 ActorKit SDK
 * 采集 https://ybj.yzcity.gov.cn/ybj/0201/zwgk_right.shtml
 * 自动遍历列表分页 + 详情页全文
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import * as cheerio from 'cheerio';

const BASE = 'https://ybj.yzcity.gov.cn';
const LIST_PATH = '/ybj/0201/zwgk_right';

/** 从 info 表格提取字段 */
function extractMeta($, label) {
  const th = $(`th:contains("${label}")`);
  if (!th.length) return '';
  return th.parent().find('td').eq(0).text().trim();
}

/** 提取分页总数 */
function parsePageCount(html) {
  const m = html.match(/createPageHTML\s*\([^,]+,\s*(\d+)/);
  return m ? parseInt(m[1], 10) : 1;
}

/** 获取页面 HTML */
async function fetchHtml(url) {
  const resp = await fetch(url);
  // 直接用 text() — 服务器返回 charset=utf-8
  return await resp.text();
}

// ----------------------------------------------------------------
// 主入口
// ----------------------------------------------------------------
await ActorKit.main(async () => {
  let totalPushed = 0;
  const input = ActorKit.getInput();
  const startPage = input?.startPage || 1;
  const endPage = input?.endPage || 3;
  const maxItems = input?.maxItems || 50;

  ActorKit.log.info('采集配置: startPage=%d, endPage=%d, maxItems=%d', startPage, endPage, maxItems);

  // ============================================================
  // 遍历列表分页
  // ============================================================
  for (let page = startPage; page <= endPage; page++) {
    if (totalPushed >= maxItems) {
      ActorKit.log.info('已达最大采集数 %d，停止', maxItems);
      break;
    }

    const listUrl = page === 1
      ? `${BASE}${LIST_PATH}.shtml`
      : `${BASE}${LIST_PATH}_${page}.shtml`;

    ActorKit.log.info('列表页: %s', listUrl);
    const listHtml = await fetchHtml(listUrl);
    const $list = cheerio.load(listHtml);

    // ============================================================
    // 提取本页文章链接
    // ============================================================
    const links = [];
    $list('ul.xbnewlists li a').each((_, el) => {
      const href = $list(el).attr('href');
      if (href) links.push(href.startsWith('http') ? href : `${BASE}${href}`);
    });

    ActorKit.log.info('  发现 %d 条链接', links.length);

    // ============================================================
    // 抓取详情页
    // ============================================================
    for (const url of links) {
      if (totalPushed >= maxItems) break;

      try {
        const detailHtml = await fetchHtml(url);
        const $ = cheerio.load(detailHtml);

        const title = $('meta[name="ArticleTitle"]').attr('content') || $('.title_cen').text().trim() || '';
        const pubDate = $('meta[name="PubDate"]').attr('content') || '';
        const source = $('meta[name="ContentSource"]').attr('content') || '';
        const organ = extractMeta($, '发文机关');
        const indexNo = extractMeta($, '索引号');
        const docNo = extractMeta($, '文号');

        let body = '';
        const $content = $('UCAPCONTENT');
        if ($content.length) {
          body = $content.clone().find('style, script').remove().end().html()?.trim() || '';
        }

        await ActorKit.pushData({
          url,
          title,
          pubDate,
          source,
          organ,
          indexNo,
          docNo,
          body,
          crawledAt: new Date().toISOString(),
        });

        totalPushed++;
        ActorKit.log.info('  已采集 [%d] %s', totalPushed, title.slice(0, 30));
      } catch (err) {
        ActorKit.log.warn('  采集失败: %s - %s', url, err?.message || String(err));
      }
    }
  }

  ActorKit.log.info('采集完成，共推送 %d 条', totalPushed);
});
