# Plan: ActorKit SDK — 迁移到 HTTP API

## Context

ActorKit 当前使用 stdout/stdin 行协议（`__REQ__`, `__DATA__`, `__ERROR__`）与 NestJS 宿主进程通信。这种方式将子进程通信协议耦合在 stdout 解析器中，限制了可扩展性。目标是将 ActorKit 切换到 HTTP API 调用，复用已有 REST 端点，同时保留日志的 stdout 输出。

环境变量 `ACTOR_API_BASE_URL` 和 `ACTOR_API_TOKEN`（JWT, role=admin）已在 `run.service.ts` 中设置，可直接用于 HTTP 认证。

---

## 实施步骤

### Step 1: 后端 — Request Queue 新增端点

#### `request-queues.service.ts` 新增方法

从 `run.service.ts` 的 `handleActorKitRequest` 移植逻辑：

| 方法 | 对应 IPC method | 行为 |
|---|---|---|
| `createQueue(name, queueId?)` | `openRequestQueue` | 查询是否存在，不存在则创建 |
| `fetchNext(queueId)` | `fetchNextRequest` | SELECT pending → UPDATE processing → 返回 |
| `markHandled(queueId, itemId)` | `markRequestHandled` | 更新 status=handled, 递增加 queue handled 计数 |
| `reclaimItem(queueId, itemId)` | `reclaimRequest` | 重置 status=pending, retry_count+1 |
| `getHead(queueId)` | `getQueueHead` | SELECT 第一个 pending 项（不修改状态） |
| `getQueueInfo(queueId)` | `getQueueInfo` | 返回队列统计（total/handled/pending） |

同时修改 `addRequest()` 返回 `{ id, url, uniqueKey }` 而非 `boolean`（控制器当前忽略返回值，向前兼容）。

#### `request-queues.controller.ts` 新增 6 个端点

```
POST   /api/request-queues                        → createQueue
POST   /api/request-queues/:id/fetch-next         → fetchNext
POST   /api/request-queues/:id/items/:itemId/mark-handled → markHandled
POST   /api/request-queues/:id/items/:itemId/reclaim      → reclaimItem
GET    /api/request-queues/:id/head               → getHead
GET    /api/request-queues/:id/info               → getQueueInfo
```

所有端点使用 `@UseGuards(JwtAuthGuard, PermissionsGuard)`，actor token（role=admin）自动放行。

---

### Step 2: 后端 — Dataset items_count 追踪

**文件**: `datasets/service.ts`

- 导入 `apifyRunTable` from `../database/schema`
- 在 `appendDatasetItem()` 插入成功后，查询 dataset 的 `run_id`，然后更新 `apify_run.items_count`

**文件**: `run/service.ts` line 463-473

- dataset insert 添加 `run_id: id`（id 是 executeActor 作用域中的 runId）

---

### Step 3: 重写 actor-kit.mjs

**文件**: `data/actors/sdk/actor-kit.mjs`

#### 移除:

- `let _pendingRequests = new Map()`, `_requestSeq`, `_stdinInitialized`
- 函数 `sendRequest()`, `ensureStdinListener()`, `nextReqId()`
- stdin `data` 事件监听器

#### 新增 HTTP 客户端:

```js
const _httpBaseUrl = process.env.ACTOR_API_BASE_URL || 'http://127.0.0.1:3002';
const _httpToken = process.env.ACTOR_API_TOKEN || '';
const _timeout = 30000;

async function _apiCall(method, path, body = null) {
  const url = `${_httpBaseUrl.replace(/\/+$/, '')}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (_httpToken) headers['Authorization'] = `Bearer ${_httpToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), _timeout);

  try {
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: controller.signal });
    clearTimeout(timer);
    const text = await res.text();
    if (!text) return null;
    const json = JSON.parse(text);
    // 解包 { error_code: 0, data: T }
    if (json && typeof json === 'object' && 'error_code' in json) {
      if (json.error_code !== 0) return null;
      return json.data !== undefined ? json.data : null;
    }
    return json;
  } catch (e) {
    return null; // 永不抛异常
  } finally { clearTimeout(timer); }
}
```

#### 方法替换对照表:

| ActorKit 方法 | 旧行为 | 新行为 |
|---|---|---|
| `pushData(data)` | `console.log('__DATA__' + JSON.stringify(payload))` | `_apiCall('POST', \`/api/datasets/${datasetId}/items\`, {data: payload})` |
| `getValue(key, opts)` | `sendRequest('getValue', {storeId, key})` | `_apiCall('GET', \`/api/kv-stores/${storeId}?key=${key}\`)` → 返回 `.value` |
| `setValue(key, val, opts)` | `sendRequest('setValue', {...})` | `_apiCall('POST', '/api/kv-stores', {storeId, storeName:'kv', key, value, contentType})` |
| `useState(name, default)` | 基于 getValue/setValue | 同上，自动切换 |
| `openRequestQueue(name, opts)` | `sendRequest('openRequestQueue', ...)` | `_apiCall('POST', '/api/request-queues', {name, queueId})` |
| `RequestQueue.addRequest` | `sendRequest('addRequest', ...)` | `_apiCall('POST', \`/api/request-queues/${id}\`, body)` |
| `RequestQueue.fetchNextRequest` | `sendRequest('fetchNextRequest')` | `_apiCall('POST', \`/api/request-queues/${id}/fetch-next\`)` |
| `RequestQueue.markRequestHandled` | `sendRequest('markRequestHandled')` | `_apiCall('POST', \`.../${id}/items/${itemId}/mark-handled\`)` |
| `RequestQueue.reclaimRequest` | `sendRequest('reclaimRequest')` | `_apiCall('POST', \`.../${id}/items/${itemId}/reclaim\`)` |
| `RequestQueue.getHead` | `sendRequest('getQueueHead')` | `_apiCall('GET', \`.../${id}/head\`)` |
| `RequestQueue.getInfo` | `sendRequest('getQueueInfo')` | `_apiCall('GET', \`.../${id}/info\`)` |

#### 保持不变:

- `BasicCrawler` — 纯内存调度器
- `ActorKit.fetch` / `configureFetch` — actor 自己的 HTTP 客户端
- `ActorKit.log.*` — 仍通过 stdout 输出 `[log]`, `[warn]`, `[error]`, `[debug]`
- `ActorKit.fail()` — 仍通过 stdout 输出 `__ERROR__`
- `ActorKit.main()`, `getInput()`, `getContext()`, `on()`, `off()`

---

### Step 4: 清理 run.service.ts

**文件**: `run/service.ts`

- **__DATA__ handler** (lines 778-791): 移除，降为 no-op guard clause
- **__REQ__ handler** (lines 794-799): 移除 guard clause
- **`handleActorKitRequest`** (lines 1170-1373): 完整删除 9-case switch
- 保留 `[log]`, `[warn]`, `[error]`, `[debug]`, `__ERROR__` 的 stdout 解析

---

## 修改文件清单

| 文件 | 变更 |
|---|---|
| `apify-service/src/request-queues/request-queues.service.ts` | +6 方法; 修改 `addRequest` 返回值 |
| `apify-service/src/request-queues/request-queues.controller.ts` | +6 端点 |
| `apify-service/src/datasets/datasets.service.ts` | +`apifyRunTable` import; appendDatasetItem 中更新 items_count |
| `apify-service/src/run/run.service.ts` | dataset insert 加 run_id; 清理 __DATA__/__REQ__/handleActorKitRequest |
| `apify-service/data/actors/sdk/actor-kit.mjs` | 重写传输层（最大改动量） |

---

## 执行顺序

1. **Step 1** (后端新端点) — 对现有系统零影响
2. **Step 2** (items_count 追踪) — 仅影响新运行
3. **Step 3** (SDK 重写) — 新运行自动同步新版 SDK
4. **Step 4** (后端清理) — 确认无旧 SDK 运行中后再清理

---

## 验证

1. 启动后端: `cd apify-service && npm run start:dev`
2. 启动前端: `cd apify-fed && npm run dev`
3. 创建并运行一个 Actor，验证:
   - Actor 正常启动，日志正确记录
   - `pushData` 写入 Dataset 并反映在 UI 中
   - QC 生命周期正常
   - KV 读写正常
4. Error handling: 停掉后端，运行 Actor，确认不崩溃
