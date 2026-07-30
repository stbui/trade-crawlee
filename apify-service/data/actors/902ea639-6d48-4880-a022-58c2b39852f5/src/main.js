/**
 * 永州市医保局 — 通知公告采集器
 *
 * 基于 Crawlee CheerioCrawler
 * 采集 https://ybj.yzcity.gov.cn/ybj/0201/zwgk_right.shtml
 * 自动遍历列表分页 + 详情页全文
 */
import { CheerioCrawler, Dataset } from 'crawlee';

const BASE = 'https://ybj.yzcity.gov.cn';
const LIST_PATH = '/ybj/0201/zwgk_right';

let totalPushed = 0;

/** 从 info 表格提取字段 */
function extractMeta($, label) {
  const th = $(`th:contains("${label}")`);
  if (!th.length) return '';
  return th.parent().find('td').eq(0).text().trim();
}

/** 提取分页总数。页面含: createPageHTML('page_div',7,1,'zwgk_right','shtml',103)  → 返回 7 */
function parsePageCount(html) {
  const m = html.match(/createPageHTML\s*\([^,]+,\s*(\d+)/);
  return m ? parseInt(m[1], 10) : 1;
}

// ----------------------------------------------------------------
// Crawler
// ----------------------------------------------------------------
const crawler = new CheerioCrawler({
  maxRequestsPerCrawl: 300,
  maxConcurrency: 5,

  async requestHandler({ $, request, enqueueLinks, log }) {
    const { label } = request;

    // ============================================================
    // 列表页
    // ============================================================
    if (label === 'list') {
      log.info(`列表页: ${request.url}`);

      // 将本页文章链接入队 → detail
      const links = await enqueueLinks({
        selector: 'ul.xbnewlists li a',
        label: 'detail',
        baseUrl: BASE,
      });
      log.info(`  入队 ${links.processedRequests?.length ?? 0} 条详情链接`);

      return;
    }

    // ============================================================
    // 详情页
    // ============================================================
    if (label === 'detail') {
      log.info(`详情页: ${request.url}`);

      const title = $('meta[name="ArticleTitle"]').attr('content') || $('.title_cen').text().trim() || '';
      const pubDate = $('meta[name="PubDate"]').attr('content') || '';
      const source = $('meta[name="ContentSource"]').attr('content') || '';

      const organ = extractMeta($, '发文机关');
      const indexNo = extractMeta($, '索引号');
      const docNo = extractMeta($, '文号');

      let body = '';
      const $content = $('UCAPCONTENT');
      if ($content.length) {
        body = $content
          .clone()
          .find('style, script')
          .remove()
          .end()
          .html()
          .trim();
      }

      await Dataset.pushData({
        url: request.url,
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
    }
  },
});