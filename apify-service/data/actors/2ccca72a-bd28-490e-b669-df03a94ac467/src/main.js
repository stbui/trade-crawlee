/**
 * crawlee-config-demo — Actor 主入口
 *
 * 两种编写方式：
 *
 * 1. ActorKit SDK（轻量，HTTP 请求 + RequestQueue + BasicCrawler）:
 *    import { ActorKit } from '../sdk/actor-kit.mjs';
 *    await ActorKit.main(async () => {
 *      const input = ActorKit.getInput();
 *      await ActorKit.pushData(result);
 *    });
 *
 * 2. Crawlee 框架（完整能力：CheerioCrawler/PlaywrightCrawler、请求队列、会话池、重试）:
 *    import { ActorKit } from '../sdk/actor-kit.mjs';
 *    import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
 *
 *    const { CheerioCrawler, RequestQueue, Dataset, KeyValueStore, log } = await setupCrawlee();
 *    await ActorKit.main(async () => {
 *      const input = ActorKit.getInput();
 *      const queue = await RequestQueue.open();              // → 宿主请求队列
 *      await queue.addRequests((input.startUrls || []).map((url) => ({ url })));
 *      const crawler = new CheerioCrawler({
 *        requestQueue: queue,
 *        async requestHandler({ request, $ }) {
 *          await Dataset.pushData({ url: request.url, title: $('title').text().trim() });  // → 宿主数据集
 *        },
 *      });
 *      await crawler.run();
 *      await ActorKit.exit({ items: (await (await Dataset.open()).getInfo())?.itemCount ?? 0 });
 *    });
 */
import { ActorKit } from '../sdk/actor-kit.mjs';

await ActorKit.main(async () => {
  const input = ActorKit.getInput();
  ActorKit.log.info('Actor 启动，输入: %j', input);

  // TODO: 在此编写采集/处理逻辑（可参考上方 Crawlee 示例）

  ActorKit.log.info('Actor 执行完成');
});
