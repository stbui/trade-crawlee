# 适配开源 Apify SDK —— 后端完全按官方 API v2 重做

## Context

trade-crawlee（自托管 Apify Console）当前 actor 运行时依赖自研 `data/actors/sdk/{crawlee-adapter.mjs, actor-kit.mjs, crawlee-utils.mjs}` 对接宿主自定义 `/api/*` REST（响应格式 `{error_code, data, msg}`、cookie JWT 认证、page/pageSize 分页），AI 生成代码也是自研 API 风格。

用户方向（已拍板）：**只对接官方 apify SDK；后端完全按 Apify 官方 API v2 重新实现（参考 apify-sdk-js / apify-client-js / crawlee 开源仓库的 API 契约）；不保留任何兼容层；现有自研方案全部推翻重做**。前端页面保留（Apify Console 对标），数据层整体切换 v2。

## 目标架构

```
React 前端 ── Bearer token ──► NestJS(3002)
                                └─ /v2/* 官方 API（唯一 API，无 /api 前缀业务路由）
actor 子进程（官方 apify@3.7.2 + crawlee@3.17.0 npm 包）
  └─ apify-client ──GET/PUT/POST /v2/... (Bearer)──►
      v2 控制器 ──► 现有 service 层（datasets/kv-stores/request-queues/run/actor 等，逻辑复用）
                   ──► SQLite (drizzle)
```

### 官方 API 契约（已验证，来自开源仓库源码）

- `apify-client`（2.24.1）的 `ApifyClient` 本身实现 Crawlee StorageClient；`baseUrl` 拼 `/v2`；认证 `Authorization: Bearer <token>`；错误体 `{error:{message,type,data}}`（ApifyApiError 解析）；dataset items 分页读响应头 `x-apify-pagination-*`；KV listKeys 用 `exclusiveStartKey/nextExclusiveStartKey`；RQ 用 `exclusiveStartId`
- `apify` 包（3.7.2）：Actor 薄封装，存储类来自 @crawlee/core；平台模式 = `APIFY_IS_AT_HOME=1`；`Actor.init()` 硬性调用 `GET /v2/actor-runs/{runId}`（charging 兜底，404 → init 失败）；未设 `ACTOR_EVENTS_WEBSOCKET_URL` 时事件系统安全跳过
- **Input/Output**：`Actor.getInput()` 读默认 KV 的 `INPUT` key；`Actor.exit(output)` 写 `OUTPUT` key
- 默认存储 id 默认值均 `'default'` → 必须注入 `ACTOR_DEFAULT_*` 为 per-run 实际 id
- 官方 @apify/log 输出格式 `[<ISO时间>] <LEVEL> <prefix>: <message>`（INFO/WARNING/ERROR/DEBUG）
- 端点语义：getOrCreate = GET 404 → POST 创建；KV records 内容协商（json/text/binary）；RQ 锁语义 listAndLockHead / prolongRequestLock / deleteRequestLock；deleteRequestLock 仅影响 processing 项

## 阶段 1：后端认证 + v2 核心资源（acts / actor-runs / datasets / key-value-stores / request-queues / logs）

### 认证重做（推翻 cookie 方案）
- `JwtAuthGuard`（common/guards/jwt-auth.guard.ts L42-57）改造为：先解析 `Authorization: Bearer`（保留 cookie 兜底过渡可选，最终只留 Bearer）；支持两种 token：① 前端登录签发的 JWT；② `apify_api_token` 表签发的 API token（`apify_api_` 前缀，查表校验）
- 新增 `POST /v2/users/login`（{email|username, password} → {token, user}）、`POST /v2/users/register`（自托管扩展端点）、`GET /v2/users/me`（原 /api/auth/me）、`PUT /v2/users/me`、`POST /v2/users/logout`（可选）
- actor 运行时 token：run.service 现有 1h admin JWT 签发逻辑保留（值注入 `APIFY_TOKEN`）

### 全局管道改造
- `response.interceptor.ts`：**删除 `{error_code:0,data}` 包装**（v2 直接返回裸对象；若为平滑过渡可保留包装但 v2 路径跳过——最终删除）
- `all-exceptions.filter.ts`：重写为 v2 错误体 `{error:{message,type,data}}` + 状态码映射（404→NotFound、400/422→InvalidInput、409→Conflict、429→RateLimitError、500→InternalError、401→Unauthorized）；新增 `ApifyV2Error extends HttpException(status,type,message,data?)`

### v2 控制器（新建 `apify-service/src/v2/` 模块，controller 前缀 `v2/...`）
按阶段 1 端点映射表实现（详细映射同前版方案，此处列要点）：
- **datasets**：GET/POST `/v2/datasets`、GET/POST/DELETE `/v2/datasets/{id}`（POST=getOrCreate，404→DatasetNotFound）、GET `/v2/datasets/{id}/items`（**裸数组 + x-apify-pagination-\* 头**，offset/limit/desc/skip/clean/fields）、POST `/v2/datasets/{id}/items`（{items}）、GET `/v2/datasets/{id}/items/download`（json/csv）、GET `/v2/datasets/{id}/statistics`、POST `/v2/datasets/{id}/clean`
- **key-value-stores**：GET/POST/DELETE `/v2/key-value-stores/{id}`、GET `/v2/key-value-stores/{id}/keys`（exclusiveStartKey 切片 + nextExclusiveStartKey + isTruncated + 分页头）、GET/PUT/DELETE `/v2/key-value-stores/{id}/records/{key}`（内容协商：json→parse、text/plain→String、octet-stream→base64 入 TEXT 列保留 contentType；GET 用 @Res() 直写，404→RecordNotFound）
- **request-queues**：GET/POST/DELETE `/v2/request-queues/{id}`、GET `/v2/request-queues/{id}/head`、POST `/v2/request-queues/{id}/head/lock`（复用 listAndLockHead，limit 默认 25，响应加 lockSecs/queueHasLockedRequests）、GET/POST `/v2/request-queues/{id}/requests`、POST `/v2/request-queues/{id}/requests/batch`、GET/PUT/DELETE `/v2/request-queues/{id}/requests/{requestId}`（PUT=updateItem：handledAt→handled 否则 pending+retry+1）、POST `/v2/request-queues/{id}/requests/{requestId}/lock`（prolong no-op 回显 lockSecs）、POST `/v2/request-queues/{id}/requests/unlock`（no-op 回显 requestIds）
- **actor-runs**：GET `/v2/actor-runs/{runId}`（**硬性**，mapRun + pricingInfo:null/chargedEventCounts:{}/options.maxTotalChargeUsd:0，status 大写枚举 SUCCEEDED/FAILED/ABORTED/TIMED-OUT/RUNNING/READY）、PUT `/v2/actor-runs/{runId}`（statusMessage，run.service 新增 updateStatusMessage）、POST `/v2/actor-runs/{runId}/abort`
- **acts**：GET/POST/DELETE `/v2/acts`、GET/PUT `/v2/acts/{id}`、POST `/v2/acts/{id}/runs`（body {input, options}）、GET `/v2/acts/{id}/runs`、POST `/v2/acts/{id}/validate-input`
- **logs**：GET `/v2/actor-runs/{id}/log`（纯文本）
- **service 层小改**：datasets.getDatasetItems 加 desc 排序；request-queues 新增 deleteRequest(queueId, itemId)；run.service 新增 updateStatusMessage

**验收**：curl 全端点矩阵（正常/404/非法输入），错误体无 error_code；actor-runs GET 200 含 charging 字段；KV 三种 contentType 往返一致；RQ 锁链路完整。

## 阶段 2：actor 运行时切官方 SDK（推翻自研适配层）

- **删除**：`data/actors/sdk/{actor-kit.mjs, crawlee-adapter.mjs, crawlee-utils.mjs, crawlee-utils.test.mjs}`
- `run/run.service.ts`：
  - L875-892 env 替换：`APIFY_IS_AT_HOME=1 / APIFY_TOKEN=<JWT> / APIFY_API_BASE_URL=http://127.0.0.1:<PORT> / APIFY_API_PUBLIC_BASE_URL=同 / ACTOR_RUN_ID / ACTOR_ID / ACTOR_DEFAULT_DATASET_ID / ACTOR_DEFAULT_KEY_VALUE_STORE_ID / ACTOR_DEFAULT_REQUEST_QUEUE_ID / APIFY_LOG_LEVEL`；移除 ACTOR_API_BASE_URL/ACTOR_API_TOKEN/ACTOR_INPUT/ACTOR_DATASET_ID
  - executeActor 创建默认 KV 后 drizzle upsert `INPUT` key = JSON.stringify(input)；finishRun 读 `OUTPUT` key 回填 `apify_run.output`（select 加 kv_store_id）
  - L953-994 日志解析重写：官方格式正则 `/^\[[0-9T:.Z+\- ]+\]\s+(INFO|WARNING|ERROR|DEBUG)\b(.*)$/` → level 映射；裸行沿用 lastLevel（堆栈续行）；stderr 默认 error；删 `__DATA__/__ERROR__` 分支
  - 删除 L772/L789-807 syncSdk 调用与 sdk 文件读取（dependencySource = mainJsContent）
  - buildCrawleeMainJs（L1196-1320）重写：`import { Actor } from 'apify'; import { CheerioCrawler, ProxyConfiguration } from 'crawlee'; await Actor.init(); ...; await crawler.run(); await Actor.exit({...})`
- `workspace/package-gen.ts`：KNOWN_PACKAGES 加 `apify: '^3.7.2'`、crawlee 改 `^3.17.0`；删 INTERNAL_PREFIXES
- `workspace/workspace.service.ts`：删 syncSdk / resolveSdkSource / DB_KEY_SDK_PATH；DEFAULT_MAIN_JS_TEMPLATE（L16-57）重写为官方 `Actor.main()` 风格
- `ai/ai.service.ts` SYSTEM_PROMPT（L13-50）重写：Actor.main / Actor.getInput / Dataset.pushData / RequestQueue.open / KeyValueStore.open+getValue+setValue / log

**验收**：hello-world actor（官方写法）全链路：Actor.init 成功（charging 不 404）→ getInput → pushData 入库 → KV state → Actor.exit → OUTPUT 回填 run.output → 日志分级入库。

## 阶段 3：后端 v2 平台扩展（前端页面全部数据源）

官方对齐资源：**actor-tasks**（GET/POST `/v2/actor-tasks`、`/{id}`、`/{id}/runs`、`/{id}/input`）、**schedules**（GET/POST `/v2/schedules`、`/{id}`、`/{id}/log`）、**webhooks**（GET/POST `/v2/webhooks`、`/{id}`、`/{id}/test`、`/{id}/dispatches`、GET `/v2/webhook-dispatches`）、**actor-builds**（GET `/v2/actor-builds/{id}`、`/{id}/log`、POST `/v2/acts/{id}/builds`、`/v2/acts/{id}/builds/{version}`）、**actor versions & env-vars**（`/v2/acts/{id}/versions`、`/v2/acts/{id}/env-vars`）、**users**（GET `/v2/users/{id}`、`/v2/users/me/usage`、`/v2/users/me/limits`）、**store**（GET `/v2/store`）

自托管扩展资源（v2 命名风格，供前端 Console 功能；前端与 actor 均走 v2 域）：
- `/v2/acts/{id}/source-files`（原 workspace CRUD：tree/file 读写，含 path 穿越防护与 package.json 同步）
- `/v2/ai/generate`（原 /api/ai/generate）
- `/v2/actor-runs/{id}/log/stream`（SSE 扩展，原 /api/runs/:id/log/stream）
- `/v2/bookmarks`、`/v2/acts/{id}/issues`、`/v2/acts/{id}/reviews`、`/v2/messages`、`/v2/notifications`、`/v2/notification-preferences`、`/v2/stats`、`/v2/stats/daily-runs`、`/v2/proxies`、`/v2/billing`、`/v2/settings/workspace`、`/v2/actor-templates`
- 删除 `POST /v2/schedules/{id}/run-now` 死链需求（前端 actors/integrations.tsx:114 的 run-now 顺手改为调 `/v2/schedules/{id}` 逻辑或去掉）

## 阶段 4：前端数据层切 v2（页面保留）

- `src/lib/api-client.ts`：`handleResponse` 重写（v2 响应形态：成功直接返回 body；错误解 `{error:{message,type}}` throw message；分页取 `{items,total}` 或数组+头）；`apiFetch` 从 `credentials:'include'` 改为 `Authorization: Bearer <localStorage token>`
- `src/auth/client.tsx` + `src/providers/auth-provider.ts`：login/register/me/logout 切 `/v2/users/*`；token 存 localStorage；AuthProvider 初始化从 localStorage 恢复（或调 /v2/users/me）
- `src/providers/data-provider.ts`：URL 模板改 v2 风格——getList 用 `offset/limit`（替代 page/pageSize，保留 desc 参数）；getMany 不再用 `by-ids`（v2 无此端点，改用多次 getOne 或筛选）；deleteMany 不再依赖 batch-delete（v2 无，逐个 DELETE）；custom 前缀 `/v2/`
- 页面手写解包迁移：~20 处 `j.error_code === 0` 改为 apiFetch 统一解包（auth、data-provider:183、AiChatPanel:68、actors/source、settings、run-inline、integrations、versions、builds、input、run-detail/modals、use-sse-log:57、messaging）
- SSE：use-sse-log.ts 端点改 `/v2/actor-runs/${runId}/log/stream`
- 导出直链：`/api/datasets/...` 直链改 `/v2/...`（run-detail/storage、modals、dataset-detail、datasets-tab、output.tsx 的 format=html）
- `src/types/index.ts`：类型对齐 v2 命名（Actor 的 defaultDatasetId 等自定义字段移除/映射；Run/Schedule/Webhook 已有 v2 意识，微调）
- `vite.config.ts` 代理不变（`^/api/` 前缀保留？改为 `^/v2/` → 3002；或同时代理 `/v2`）

**验收**：前端全部页面回归（登录/注册、dashboard、actors 全 tab、run-detail 日志 SSE+输出+存储、storage 三模块、schedules、integrations、settings、AI 生成、工作区编辑器）。

## 阶段 5：清理 + 存量迁移 + 端到端验证

- 删除后端 `/api/*` 控制器与模块（apify.controller.ts、auth 模块按 v2 users 重写、datasets/kv-stores/request-queues/run 等控制器全部替换为 v2 控制器；service 层保留复用）
- 存量 5 个 actor 迁移官方写法（data/actors/ 下 618d7f99 武汉财政、6a3dc974 冷水滩、6c685ab6 通用采集器、7fb7cfc0 郑州人社、902ea639 永州医保）：`ActorKit.*` → `Actor.*`；增量状态 `kv_actor_<actorId>` store 数据在 DB 不动，改为 `KeyValueStore.open(\`kv_actor_${process.env.ACTOR_ID}\`)` 直读 → **状态零丢失**；crawlee-utils 纯函数内联
- 端到端链路验证：前端启动 run → 写 INPUT → spawn（官方 env）→ 队列 lock/batch/update/handled 全流程 → pushData 去重 → SessionPool/KV state → OUTPUT 回填 → 统计校准 → 日志入库 + SSE + webhook
- 边界：超时 SIGTERM 进程组杀、并发两 run、重复 pushData、crawlee 配置驱动模式（crawlee-main.js 生成路径）、AI 生成代码可运行
- 前端回归全页面

## 风险与回退

| 风险 | 缓解 |
|---|---|
| apify-client 分页头名不确定 | 阶段 1 前用 /tmp `npm i apify-client` 读 dist 确认常量；body+headers 双写兜底 |
| chargingManager 字段依赖 | GET actor-runs 返回完整 Run 形状（pricingInfo:null 等）；兜底注入 APIFY_ACTOR_PRICING_INFO 假 JSON |
| 前端切换面大（~20 处手写解包 + provider 重写） | 解包收敛在 api-client.ts；页面逐页迁移验证 |
| npm install 120s 超时 | 预热 workspace 或调大 |
| RQ 无锁过期（run 崩溃卡队列） | 可选增强：listAndLockHead 认领过期 processing（updated_at < now-lockSecs）；不阻塞 |
| 认证切换影响面 | Bearer guard 先兼容 cookie 过渡，最后移除 |

## 关键文件

- 新建 `apify-service/src/v2/`（模块 + 各资源控制器 + apify-v2.error.ts + v2.util.ts）
- `apify-service/src/common/guards/jwt-auth.guard.ts`（Bearer 认证）、`common/interceptors/response.interceptor.ts` + `common/filters/all-exceptions.filter.ts`（v2 响应/错误规范）
- `apify-service/src/run/run.service.ts`（env 注入、INPUT/OUTPUT、日志解析、buildCrawleeMainJs、updateStatusMessage、删 syncSdk）
- `apify-service/src/workspace/workspace.service.ts` + `package-gen.ts`、`apify-service/src/ai/ai.service.ts`
- `apify-fed/src/lib/api-client.ts`、`providers/{data-provider,auth-provider}.tsx`、`auth/client.tsx`、`types/index.ts`、`hooks/use-sse-log.ts`
- 删除：`data/actors/sdk/`、后端 `/api/*` 控制器、前端 `{error_code}` 手写解包
