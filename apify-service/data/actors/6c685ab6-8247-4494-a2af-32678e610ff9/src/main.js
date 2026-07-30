/**
 * 湖南省统计局 — 通知公告采集器
 *
 * 基于 ActorKit SDK
 * 采集 https://tjj.hunan.gov.cn/hntj/xxgk/tzgg/index.html
 * 自动遍历列表分页 + 详情页全文
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import * as cheerio from 'cheerio';

const BASE = 'http://tjj.hunan.gov.cn';

/** 获取页面 HTML */
async function fetchHtml(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  return await resp.text();
}

/** 提取分页总数 */
function parsePageCount(html) {
  const m = html.match(/createPageHTML\s*\([^,]+,\s*(\d+)/);
  return m ? parseInt(m[1], 10) : 1;
}

// ----------------------------------------------------------------
// 主入口
// ----------------------------------------------------------------
await ActorKit.main(async () => {
  let totalPushed = 0;
  const input = ActorKit.getInput();
  const startPage = input?.startPage || 1;
  const endPage = input?.endPage || 2;
  const maxItems = input?.maxItems || 30;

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
      ? BASE + '/hntj/xxgk/tzgg/index.html'
      : BASE + '/hntj/xxgk/tzgg/index_' + page + '.html';

    ActorKit.log.info('列表页: %s', listUrl);
    const listHtml = await fetchHtml(listUrl);
    const $list = cheerio.load(listHtml);

    // ============================================================
    // 提取本页文章链接
    // ============================================================
    const links = [];
    $list('ul.list_gkzd_content li').each((_, el) => {
      const a = $list(el).find('a');
      const href = a.attr('href');
      const title = a.attr('title') || a.text().trim();
      const date = $list(el).find('span').text().trim();
      if (href) {
        links.push({
          url: href.startsWith('http') ? href : BASE + href,
          title,
          date,
        });
      }
    });

    ActorKit.log.info('  发现 %d 条', links.length);

    // ============================================================
    // 抓取详情页
    // ============================================================
    for (const link of links) {
      if (totalPushed >= maxItems) break;

      try {
        const detailHtml = await fetchHtml(link.url);
        const $ = cheerio.load(detailHtml);

        // 从 meta 标签提取
        const title = $('meta[name="ArticleTitle"]').attr('content') || link.title;
        const pubDate = $('meta[name="Pubdate"]').attr('content')
          || $('meta[name="PubDate"]').attr('content')
          || link.date;
        const source = $('meta[name="ContentSource"]').attr('content') || '';
        const description = $('meta[name="Description"]').attr('content') || '';

        // 提取正文内容
        let body = '';
        const $content = $('div.TRS_Editor, div.content, div.article-content');
        if ($content.length) {
          body = $content.first()
            .clone()
            .find('script, style, iframe')
            .remove()
            .end()
            .html()
            ?.trim() || '';
        }

        await ActorKit.pushData({
          url: link.url,
          title,
          pubDate,
          source,
          description,
          body,
          crawledAt: new Date().toISOString(),
        });

        totalPushed++;
        ActorKit.log.info('  已采集 [%d] %s', totalPushed, title.slice(0, 35));
      } catch (err) {
        ActorKit.log.warn('  采集失败: %s - %s', link.url.slice(-40), err?.message || String(err));
      }
    }
  }

  ActorKit.log.info('采集完成，共推送 %d 条', totalPushed);
});
