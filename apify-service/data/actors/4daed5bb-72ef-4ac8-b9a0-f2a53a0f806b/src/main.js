/**
 * crawlee-playwright-demo — PlaywrightCrawler + 系统 Chrome 验证
 */
import { ActorKit } from '../sdk/actor-kit.mjs';
import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';

const { PlaywrightCrawler, RequestQueue, Dataset, log } = await setupCrawlee();

await ActorKit.main(async () => {
  const input = ActorKit.getInput();
  const urls = input.startUrls || ['http://127.0.0.1:8899/', 'http://127.0.0.1:8899/a'];
  const queue = await RequestQueue.open();
  await queue.addRequests(urls.map((url) => ({ url })));

  const crawler = new PlaywrightCrawler({
    requestQueue: queue,
    maxRequestsPerCrawl: 5,
    // 使用系统 Chrome（适配器已探测路径，无需下载浏览器二进制）
    launchContext: { useChrome: true },
    async requestHandler({ request, page }) {
      const title = await page.title();
      await Dataset.pushData({ url: request.url, title, engine: 'playwright' });
      log.info(`浏览器抓取完成: ${request.url} → ${title}`);
    },
  });
  await crawler.run();

  const dataset = await Dataset.open();
  const info = await dataset.getInfo();
  await ActorKit.exit({ items: info?.itemCount ?? 0 });
});
