# Crawlee 集成 — StorageClient 完整适配

## Context

系统（trade-crawlee）的 Actor 执行链路：子进程 `node src/main.js`（工作区 `data/actors/<id>/`），通过 SDK（`data/actors/sdk/actor-kit.mjs`）与宿主 REST API 通信（数据/队列/KV/日志）。当前 SDK 只有迷你爬虫抽象（RequestQueue + BasicCrawler），用户想直接用 **Crawlee 框架**（Apify 官方爬虫框架，npm `crawlee` 3.17.0）编写执行器代码，让 `Dataset.pushData()` / `RequestQueue.open()` / `KeyValueStore` 原生 API 直接落到系统现有表（apify_dataset_item / apify_request_queue / apify_kv_store），日志进 apify_run_log。

方案：实现 Crawlee 的 `StorageClient` 接口（已从 @crawlee/types 3.17.0 源码确认全部方法签名），注入方式 `Configuration.useStorageClient(client)`（@crawlee/core 3.17 已确认），映射到宿主现有 REST API + 补齐 3 个缺失的 request-queue 端点。日志用 @apify/log 自定义 Logger（`log.setOptions({ logger })`，Logger 抽象类实现 `_log()`）输出到 stdout，复用宿主已解析的 `[level]` 前缀协议 —— 零后端改动。运行/中止/超时/依赖安装机制全部复用现有 `runActorProcess`。

## 已验证的关键事实

- Crawlee 最新 3.17.0，`crawlee` 已内置 package-gen 的 KNOWN_PACKAGES（`^3.12.0`）→ **依赖生成零改动**
- `StorageClient` 接口（/tmp/crawlee-types/package/storages.d.ts）：`datasets()/dataset(id)/keyValueStores()/keyValueStore(id)/requestQueues()/requestQueue(id)` + 可选 `purge/teardown/setStatusMessage`
- RequestQueue 调用路径（@crawlee/core 3.17 request_provider.js / request_queue.js 已读）：
  - `fetchNextRequest` = `listHead({limit})` → `getRequest(id)`（检查 handledAt）
  - `markRequestHandled`/`reclaimRequest` 底层都是 `updateRequest(request, {forefront})`
  - `addRequests` 批量走 `batchAddRequests`
- `Dataset.open()` 无参 → 默认名 `'default'`；打开时若 `storageClient.purge` 存在会调 purgeDefaultStorages（实现为 no-op 防误清）
- @apify/log：自定义 logger 需继承抽象 `Logger` 实现 `_log(level, message, data?, exception?, opts?)`
- 宿主所有存储端点带 JWT（ACTOR_API_TOKEN 是 admin 角色的 1h JWT，Bearer 头即可过权限），全局前缀 `/api`，响应 `{ error_code, data }`（actor-kit.mjs 的 `_apiCall` 模式可复用）

## 后端改动（apify-service）

### 1. request-queues 端点（controller + service + dto）

| 端点 | 说明 |
|------|------|
| `GET /api/request-queues/:id/head`（扩展） | 支持 `?limit=N`（默认 1），返回 N 个 pending 项（不改变状态），供 `listHead` |
| `GET /api/request-queues/:id/items/:itemId`（新增） | 返回单个请求详情 `{ id, url, uniqueKey, method, headers, payload, retryCount, maxRetries, status, errorMessages?... }`，供 `getRequest` |
| `PUT /api/request-queues/:id/items/:itemId`（新增） | body 任意字段；`handledAt` 存在 → 标记 handled（等同 mark-handled）；否则 → 回 pending 并更新字段（retryCount/url/errorMessages 等，等同 reclaim + 字段更新）。返回 `{ requestId, wasAlreadyPresent: false, wasAlreadyHandled }` |

现有 `mark-handled`/`reclaim` 端点保留不动（兼容老 actor-kit）。

### 2. run.service.ts deleteRun

清理命名 KV store：新增 `LIKE 'kv_run_<id>_%'` 清理（对齐已有 `queue_run_<id>_%` 模式，run.service.ts:428-436 附近）。

## SDK 适配器（新文件 `apify-service/data/actors/sdk/crawlee-adapter.mjs`）

与 actor-kit.mjs 平级，导出 `setupCrawlee()`：动态 `import('crawlee')` → `Configuration.useStorageClient(new TradeStorageClient())` + `log.setOptions({ logger: new TradeLogger() })` → 返回重导出的 `{ CheerioCrawler, PlaywrightCrawler, RequestQueue, Dataset, KeyValueStore, log, Configuration }`。HTTP 客户端复用 actor-kit 的 `_apiCall` 模式（复制实现，BASE_URL/TOKEN 读 `ACTOR_*` 环境变量）。

### TradeStorageClient 接口映射表

**默认名解析**（collection 层 getOrCreate）：
- `datasets().getOrCreate(name)`：`'default'`/undefined → `{ id: env.ACTOR_DATASET_ID }`；命名 → `POST /api/datasets { name, actorId }` 真实创建
- `keyValueStores().getOrCreate(name)`：`'default'` → `kv_run_<runId>`（env）；命名 → 命名约定 `kv_run_<runId>_<name>`（不调 API，写入时 upsert 自动建）
- `requestQueues().getOrCreate(name)`：`'default'` → `queue_run_<runId>`（env）；命名 → `POST /api/request-queues { name, queueId: queue_run_<runId>_<name> }`（已有端点，幂等）
- 各 collection 的 `list()` → 返回空列表（crawlee 热路径不用）

**DatasetClient**：

| crawlee 方法 | 宿主映射 |
|---|---|
| `pushItems(items)` | `POST /api/datasets/:id/items` `{ items }`（已有，含去重） |
| `listItems({offset,limit,desc})` | `GET /api/datasets/:id/items`（page/pageSize 换算；desc 忽略）→ 映射 `PaginatedList` |
| `get()` | `GET /api/datasets/:id` → `DatasetInfo`（时间字段合成） |
| `delete()` | `DELETE /api/datasets/:id` |
| `update()` | no-op → `{}` |
| `downloadItems()` | `GET /api/datasets/:id/export?format=json` → Buffer |

**KeyValueStoreClient**：

| `getRecord(key)` | `GET /api/kv-stores/:id?key=xxx`；contentType=json 时 `JSON.parse(value)`，404 → undefined |
| `setRecord({key,value,contentType})` | `POST /api/kv-stores`（value 序列化：json→stringify，buffer→base64） |
| `deleteRecord(key)` | `DELETE /api/kv-stores/:id?key=xxx` |
| `recordExists(key)` | `GET` + 404 判断 |
| `listKeys({limit,prefix})` | `GET /api/kv-stores/:id`（全量 keys，本地过滤/分页） |
| `get()` | 合成 info `{ id, name }`（无 stats） |
| `update()` | no-op |

**RequestQueueClient**（核心，见上表后端改动）：

| `listHead({limit})` | `GET .../head?limit=N` → `QueueHead`（items 映射 RequestQueueHeadItem，queueModifiedAt=now） |
| `getRequest(id)` | `GET .../items/:itemId` → RequestSchema（handledAt 未设置；headers/payload 解析） |
| `addRequest(request,{forefront})` | `POST .../:id`；宿主返回 null（重复）→ `{ requestId: '', wasAlreadyPresent: true, wasAlreadyHandled: false }` |
| `batchAddRequests(requests)` | for 循环 `addRequest` |
| `updateRequest(request)` | `PUT .../items/:itemId`（handledAt→handled / 回 pending） |
| `get()` | `GET .../info` → RequestQueueInfo |
| `delete()` | `DELETE .../:id` |
| `update()` / `deleteRequest()` | no-op（3.17 热路径未用） |

**TradeLogger**：继承 @apify/log 的 `Logger`，`_log(level, message, data, exception)` → `console.log('[log]'/'[warn]'/'[error]'/'[debug]' + ' ' + message)`（level 用 `log.LEVELS` 数字对照），数据挂 `[data]` 前缀行。宿主 run.service.ts:896 已有解析逻辑。

**purge/teardown/setStatusMessage**：no-op（purge 必须 no-op，crawlee 打开存储时若存在会调用，防误清默认存储）。

## 集成点

1. `workspace.service.ts syncSdk`（workspace.service.ts:137）— 同步 actor-kit.mjs 的同时复制 `crawlee-adapter.mjs`（两个文件一起 copyFile）
2. `workspace.service.ts DEFAULT_MAIN_JS_TEMPLATE`（可选）— 模板注释加 crawlee 用法示例
3. `run.service.ts` — 无需改（子进程机制已通用）
4. 前端 — 无需改（`sourceType` 已含 crawlee；脚本型 actor 走子进程路径）

## 执行器代码示例（写给用户的模板）

```js
import { ActorKit } from '../sdk/actor-kit.mjs';
import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';

const { CheerioCrawler, RequestQueue, Dataset, log } = setupCrawlee();

await ActorKit.main(async () => {
  const input = ActorKit.getInput();
  const queue = await RequestQueue.open();          // → queue_run_<runId>
  await queue.addRequests((input.startUrls || []).map((url) => ({ url })));

  const crawler = new CheerioCrawler({
    requestQueue: queue,
    async requestHandler({ request, $ }) {
      await Dataset.pushData({ url: request.url, title: $('title').text().trim() });
      log.info(`已抓取: ${request.url}`);
    },
  });
  await crawler.run();
  await ActorKit.exit({ items: (await Dataset.getInfo())?.itemCount });
});
```

## 验证

1. 重启后端 → curl 新端点：head?limit=3、GET item、PUT item（handledAt 标记 / 回 pending）
2. 创建脚本型 actor，源码用上面模板（startUrls 指向 example.com），package.json 自动生成含 `crawlee` 依赖
3. 运行 → 检查：run 日志（crawlee 日志进 apify_run_log）、dataset 有数据、request queue 状态 pending→handled、items_count 校准正确
4. 验证命名存储：`KeyValueStore.open('config')` → 出现在 kv_run_<runId>_config；删除 run 后级联清理
5. 验证中止（abort 运行 → 进程组 kill）与超时兜底
6. 回归：老 actor-kit 脚本 actor 仍正常（mark-handled/reclaim 端点未动）

## 范围外（后续可选）

- `PlaywrightCrawler`：需要 playwright npm 包 + 浏览器二进制（`npx crawlee install`），与现有 playwright-core 系统 Chrome 策略不同，单独做
- SessionPool / ProxyConfiguration 对接宿主代理配置
- 前端源码编辑器模板/文档
