/**
 * 由系统生成的 Crawlee 配置驱动脚本（sourceType=crawlee）
 * 配置来源: httpTemplate，修改请在 Actor 配置中操作
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';

const { CheerioCrawler, RequestQueue, Dataset, ProxyConfiguration, log, proxyUrls } = await setupCrawlee();

const CONFIG = {
  "mode": "html",
  "startUrls": [
    "http://127.0.0.1:8899/"
  ],
  "itemSelector": "div.item",
  "fields": [
    {
      "name": "name",
      "selector": "span.name",
      "attribute": "text",
      "type": "string",
      "defaultValue": null
    }
  ],
  "maxItems": 10,
  "concurrentRequests": 2
};

/** 简易 JSONPath 取值（http 模式用） */
function resolveJsonPath(obj, path) {
  if (!path || obj === null || obj === undefined) return undefined;
  const cleanPath = path.replace(/^\$\.?/, '');
  if (!cleanPath) return obj;
  let current = obj;
  for (const part of cleanPath.split('.')) {
    if (current === null || current === undefined) return undefined;
    const arrMatch = part.match(/^(\w+)?\[(\d+)\]$/);
    if (arrMatch) {
      const [, key, indexStr] = arrMatch;
      const idx = parseInt(indexStr, 10);
      if (key) current = current[key];
      if (Array.isArray(current)) current = current[idx];
      else return undefined;
    } else if (Array.isArray(current)) {
      return undefined;
    } else {
      current = current[part];
    }
  }
  return current;
}

function castField(v, f) {
  if (v === null || v === undefined || v === '') return f.defaultValue ?? null;
  if (f.type === 'number') return Number(v) || 0;
  if (f.type === 'boolean') return v === true || v === 'true' || v === '1';
  return String(v);
}

await ActorKit.main(async () => {
  const queue = await RequestQueue.open();
  await queue.addRequests(CONFIG.startUrls.map((url) => ({ url })));

  const crawler = new CheerioCrawler({
    requestQueue: queue,
    maxRequestsPerCrawl: CONFIG.maxItems,
    maxConcurrency: CONFIG.concurrentRequests,
    requestHandlerTimeoutSecs: 60,
    ...(proxyUrls.length > 0 ? { proxyConfiguration: new ProxyConfiguration({ proxyUrls }) } : {}),
    async requestHandler({ request, $ }) {
      try {
        const items = [];
        if (CONFIG.mode === 'http') {
          let json = null;
          try { json = JSON.parse($('body').text()); } catch { /* 非 JSON 响应 */ }
          const rawList = CONFIG.itemSelector ? resolveJsonPath(json, CONFIG.itemSelector) : null;
          const list = Array.isArray(rawList) ? rawList : (rawList ? [rawList] : (Array.isArray(json) ? json : []));
          for (const raw of list) {
            const item = {};
            for (const f of CONFIG.fields) {
              item[f.name] = castField(resolveJsonPath(raw, f.selector), f);
            }
            if (Object.values(item).some((v) => v !== null)) items.push(item);
          }
        } else if (CONFIG.itemSelector) {
          $(CONFIG.itemSelector).each((_, el) => {
            const item = {};
            for (const f of CONFIG.fields) {
              let v = null;
              if (f.attribute && f.attribute !== 'text') {
                v = $(el).find(f.selector).first().attr(f.attribute) || null;
              } else {
                v = $(el).find(f.selector).first().text().trim() || null;
              }
              item[f.name] = castField(v, f);
            }
            if (Object.values(item).some((v) => v !== null)) items.push(item);
          });
        } else {
          const text = $('body').text().trim();
          items.push({ url: request.url, text: text.substring(0, 2000), length: text.length });
        }
        if (items.length > 0) await Dataset.pushData(items);
        else log.warn(`未提取到数据: ${request.url}`);
      } catch (err) {
        log.error(`提取失败: ${request.url} — ${err?.message || err}`);
      }
    },
  });

  await crawler.run();
  const dataset = await Dataset.open();
  const info = await dataset.getInfo();
  await ActorKit.exit({ items: info?.itemCount ?? 0 });
});
