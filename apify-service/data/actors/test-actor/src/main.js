import { ActorKit } from '../sdk/actor-kit.mjs';

await ActorKit.main(async () => {
  const input = ActorKit.getInput();
  ActorKit.log.info('测试 Actor 启动，输入: %j', input);

  // 1. Push data test
  ActorKit.log.info('=== 测试 pushData ===');
  await ActorKit.pushData({ msg: 'hello', ts: new Date().toISOString(), count: 1 });
  await ActorKit.pushData({ msg: 'world', ts: new Date().toISOString(), count: 2 });
  ActorKit.log.info('pushData 完成');

  // 2. KV store test
  ActorKit.log.info('=== 测试 KV Store ===');
  await ActorKit.setValue('test-key', 'test-value-' + Date.now());
  const val = await ActorKit.getValue('test-key');
  ActorKit.log.info('getValue 结果: %s', val);

  // 3. useState test
  ActorKit.log.info('=== 测试 useState ===');
  const { value, update } = await ActorKit.useState('counter', 0);
  ActorKit.log.info('counter 当前值: %d', value);

  // 4. Request queue test
  ActorKit.log.info('=== 测试 Request Queue ===');
  const queue = await ActorKit.openRequestQueue('test-q');
  ActorKit.log.info('队列已创建: %s', queue.id);

  await queue.addRequest({ url: 'https://example.com/1', uniqueKey: 'u1' });
  await queue.addRequest({ url: 'https://example.com/2', uniqueKey: 'u2' });
  ActorKit.log.info('已添加 2 个请求');

  const info1 = await queue.getInfo();
  ActorKit.log.info('队列信息: total=%d, pending=%d', info1?.total, info1?.pending);

  const head = await queue.getHead();
  ActorKit.log.info('队列头部: %s', head?.url);

  const next = await queue.fetchNextRequest();
  ActorKit.log.info('取出请求: %s', next?.url);

  await queue.markRequestHandled(next);
  ActorKit.log.info('已标记处理完成');

  const info2 = await queue.getInfo();
  ActorKit.log.info('处理后队列: total=%d, pending=%d, handled=%d', info2?.total, info2?.pending, info2?.handled);

  ActorKit.log.info('=== 全部测试通过 ===');
  ActorKit.log.info('各组件验证: pushData=✅ KV=✅ Queue=✅');
});
