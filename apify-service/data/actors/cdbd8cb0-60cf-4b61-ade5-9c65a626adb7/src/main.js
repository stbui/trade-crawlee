/**
 * site-demo-yz — Actor 主入口
 *
 * 基于官方 apify SDK（Actor.main 自动完成初始化/存储/清理）：
 * - 输入: await Actor.getInput()（宿主默认 KV 的 INPUT key）
 * - 数据集: await Dataset.pushData(item)（写入宿主数据集）
 * - 队列: await Actor.openRequestQueue()（Crawlee 请求队列，断点续采）
 * - KV: const store = await Actor.openKeyValueStore(); await store.setValue(key, value)
 * - 日志: log.info/warning/error
 * - 输出: await Actor.setValue('OUTPUT', result)（宿主回填 run.output）
 */
import { Actor, Dataset, log } from 'apify';
import { CheerioCrawler } from 'crawlee';

await Actor.main(async () => {
  const input = (await Actor.getInput()) || {};
  log.info('Actor 启动，输入: ' + JSON.stringify(input));

  // 示例：Crawlee 爬虫
  // const queue = await Actor.openRequestQueue();
  // await queue.addRequests((input.startUrls || []).map((url) => ({ url })));
  // const crawler = new CheerioCrawler({
  //   requestQueue: queue,
  //   async requestHandler({ request, $ }) {
  //     await Dataset.pushData({ url: request.url, title: $('title').text().trim() });
  //   },
  // });
  // await crawler.run();

  // TODO: 在此编写采集/处理逻辑

  await Actor.setValue('OUTPUT', { ok: true });
  log.info('Actor 执行完成');
});
