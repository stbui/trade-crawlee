# 执行器（Actor）代码改造计划

## Context

对 6 个政府网站采集执行器做了代码审查，发现以下问题，用户已批准改造路线：

1. **裸 crawlee 执行器**（902ea639 永州医保局）未接 `setupCrawlee()` 适配器，队列/标签路由依赖本地文件存储，与宿主存储链路不一致；10eaccd4 是同站半成品（**孤儿目录**，DB 无记录、零 run）
2. **重复代码**：`sanitizeBody/decodeNumericEntities/plainText/分页构建/统计上报` 在 4 个执行器中反复复制
3. **编码处理不一致**：仅冷水滩（6a3dc974）处理 GBK 编码，其他执行器 `resp.text()` 默认 UTF-8，政府老站有乱码风险
4. **pushData 失败静默**：actor-kit `_apiCall` 永不抛异常返回 null，执行器统计虚增
5. **useState 跨运行持久化不生效**（隐性 bug）：每次 run 创建独立 KV Store（`kv_run_<runId>`），"运行计数"永远从 #1 开始 → 增量采集无法实现
6. **队列 API 是 N+1 网络往返**：`addRequests`/`batchAddRequests` 逐条 POST，`listAndLockHead` 循环 fetch-next；且 `fetchNext` 两步非原子（SELECT+UPDATE），并发可能重复认领
7. **输出 schema 字段命名不统一**（`pubDate/publishDate/time`、`url/sourceUrl`、`crawledAt/scrapedAt`）

目标：抽 SDK 公共层消除重复、修复 useState/pushData/fetchNext 缺陷、加批量队列端点、补增量采集、统一 schema、清理孤儿目录。

## 关键现状（已验证）

- SDK 源 `apify-service/data/actors/sdk/`（actor-kit.mjs + crawlee-adapter.mjs），运行时由 `WorkspaceService.syncSdk`（workspace.service.ts:155-185）复制到各执行器 `sdk/` 目录 —— **改 SDK 源文件即可全局生效，下次运行自动覆盖副本**
- 依赖自动生成：`run.service.ts:787-797` 拼 main.js + crawlee-adapter.mjs 源码 → `package-gen.ts` 提取 import（含动态 import）→ 生成/合并 package.json。**新 utils 文件需加入拼接，其依赖才能被自动检测**
- 宿主 `POST /api/datasets/:id/items` 已支持 `{ items: [] }` 批量（hash 去重），**数据集侧零改动**
- KV store 表 `(id, key)` 复合主键 + upsert 自动建行，`kv_actor_<actorId>` 无需新端点
- DB 层 `idx_apify_rqi_unique` 实为 UNIQUE 索引（database.service.ts:166），但 schema.ts:146 声明为非唯一 `index()` —— 有漂移，需对齐
- seed/actors/yz-city-gov/main.js 是旧版 axios 代码（注释写"扬州市"），站点与 902ea639 相同，整体替换

## 阶段划分（A→B→C→D，C 依赖 A+B）

### 阶段 A：SDK 公共层 + SDK 修复（无宿主 API 依赖）

**A1. 新建 `apify-service/data/actors/sdk/crawlee-utils.mjs`**（纯函数与 IO 分离，便于单测）：
- `detectCharset(buffer, contentType)` / `decodeBuffer(buffer, charset)` — 从 6a3dc974 移植编码检测（Content-Type charset 优先，meta charset 回退；非 UTF-8 动态 `import('iconv-lite')`，缺包回退）
- `sanitizeBody($, $container, { unwrap: ['span','strong'] })` — 从郑州/武汉抽出（解包、清脚本/属性、去 `<o:p>`、压缩空白）
- `decodeNumericEntities(str)` / `plainText($, html, maxLen)` — 从郑州/武汉抽出
- `buildPageUrl(baseUrl, page, { mode: 'suffix'|'param', paramName })` — 统一分页构建
- `fetchHtml(url, { headers })` — 返回 `{ html, charset, status }`，用全局 fetch
- `saveCrawlSummary(summary)` / `bumpRunCounter()` — 统一统计上报（检查返回值）
- `createIncrementalState(key, { enabled, maxEntries=20000 })` — 内存 Set + 惰性 flush 到 useState，提供 has/add/filter/flush/size

**A2. 改 `data/actors/sdk/actor-kit.mjs`**：
- `_ctx` 加 `actorId`（读 `ACTOR_ACTOR_ID`）
- `resolveStoreId()`（:49-51）：显式 storeId → `kv_actor_<actorId>`（有 actorId 时）→ 回退 run 级 kvStoreId。getValue/setValue/useState 共用，一处改动全部生效
- `pushData`（:320-332）返回 boolean，失败 `console.log('[error]')` + return false

**A3. 宿主两处小改**：
- `run.service.ts` env（:865-881）加 `ACTOR_ACTOR_ID: actor.id`
- `run.service.ts` 依赖拼接（:787-797）追加第三个文件 `sdk/crawlee-utils.mjs`（读不到忽略）
- `workspace.service.ts` `syncSdk`（:155-185）加第三段 copyFile（crawlee-utils.mjs）

**A4. 新建 `data/actors/sdk/crawlee-utils.test.mjs`**（node:test 内置框架）：测 detectCharset/decodeBuffer/sanitizeBody/decodeNumericEntities/buildPageUrl/createIncrementalState（cheerio 动态 import，从有 cheerio 的执行器目录跑）

### 阶段 B：宿主批量队列 API + 顺带修复

**B1. `src/request-queues/request-queues.service.ts`**：
- 新增 `batchAdd(queueId, requests)`：drizzle `insert().values(rows).onConflictDoNothing({ target: [queue_id, unique_key] }).returning(...)`，**分批 64 行/语句**（SQLite 变量上限 999），分片后一次 UPDATE 队列计数 +N，返回 `{ added, duplicated }`（duplicated = 传入减 added 差集）
- 新增 `listAndLockHead(queueId, limit)`：单条原子 SQL `UPDATE ... SET status='processing' WHERE id IN (SELECT id ... WHERE queue_id=? AND status='pending' ORDER BY priority, created_at LIMIT ?) RETURNING ...`
- `fetchNext`（:147-165）改为同构原子模式（`UPDATE ... LIMIT 1 RETURNING`），修复并发重复认领
- `markHandled`（:168-179）加幂等检查：原 status 已是 handled 时不加计数

**B2. `src/request-queues/request-queues.controller.ts`**：新增 `POST :id/batch`、`POST :id/list-and-lock-head`（与 `:id/fetch-next` 同段数不同字面量，NestJS 静态路由优先无冲突）

**B3. 新建 `src/request-queues/dto/batch-add.dto.ts`**（复用 AddRequestDto 字段）

**B4. `src/database/schema.ts:146`**：`index()` → `uniqueIndex()`，消除与真实 DDL 漂移（一行）

### 阶段 C：执行器改造（5 个）

**C1. `data/actors/sdk/crawlee-adapter.mjs`**：
- `batchAddRequests`（:389-406）先调 `POST /:id/batch`，失败回退逐条（兼容旧宿主）
- `listAndLockHead`（:464-486）先调 `POST /:id/list-and-lock-head`，失败回退逐条 fetch-next

**C2. `data/actors/sdk/actor-kit.mjs`**：`RequestQueue.addRequests`（:150-154）长度 >1 时调 `/batch`（失败回退逐条）

**C3. 902ea639（永州医保局）重写** — 最重一处：
- 换 `setupCrawlee()`；**label 路由改 default handler 按 URL 分流**（宿主队列不持久化 userData）：`LIST_URL_RE = /zwgk_right/`，实施时 curl 实网验证分流（详情 URL 不含该特征），兜底加"不以 content_ 开头"双条件
- 种子入队不带 userData；删除本地 `storage/` 残留目录
- 解析/统计/增量/计数检查全部用 utils 与 C8 schema

**C4. 7fb7cfc0（郑州）**：删本地工具函数（:30-94）改引 utils；`sourceUrl→url`、`scrapedAt→crawledAt`；增量 + pushData 检查
**C5. 618d7f99（武汉）**：同上（删 :38-81 重复函数）
**C6. 6a3dc974（冷水滩）**：保留 axios 实例；编码检测换 utils 纯函数；`publishDate→pubDate`；pushData 返回值检查（当前失败静默是本执行器最实际的 bug）；增量
**C7. 6c685ab6（湖南统计）**：保留配置驱动架构；编码换 utils；`time→pubDate` + 补 summary（唯一用 `time` 的执行器）；`function` 型分页分支保留本地（utils 不支持）；增量

**C8. schema 统一契约**：基座 `{ title, pubDate, source, content, summary, url, crawledAt }` + 站点扩展字段（郑州 indexNumber/agency/docDate 等保留）。只影响新写入行

### 阶段 D：清理 + seed 同步 + 端到端验证

**D1. 删除孤儿目录**（sqlite3 双确认 DB 无引用后）：
`rm -rf data/actors/10eaccd4-7c1b-4e15-93bc-787feeff6991 data/actors/test-actor`

**D2. seed 模板同步**（运行期由 syncSdk 补 sdk/，只需 main.js）：
- lst-city-gov ← 6a3dc974、wuhan-czj-gov ← 618d7f99、zhengzhou-rsj-gov ← 7fb7cfc0、yz-city-gov ← 902ea639（整体替换旧 axios 版）

## 关键风险

1. **902ea639 分流规则**：列表页与详情页都是 .shtml，只能按路径特征分流 → 实施时先 curl 列表页验证详情 URL 形态
2. **batchAdd 必须分片**（≤64 行/语句），否则 100+ 条入队超 SQLite 变量上限直接报错
3. **A3 两处改动缺一不可**（依赖拼接 + syncSdk），漏改会"找不到 crawlee-utils.mjs"或"iconv-lite 未装"
4. **增量状态持久化于 kv_actor_**：`maxEntries` 上限必须实现（建议 20000），否则长跑状态失控；进程崩溃丢当次新增（可接受，站点幂等）
5. **useState 语义变化**：crawl:summary 从 run 级（随 run 级联删除）变 actor 级（持久 last-write-wins）——符合增量采集需求，注意清理策略

## 验证方案

1. `cd apify-service && npm run build` 通过（宿主 TS）
2. SDK 单测：`cd data/actors/7fb7cfc0-... && NODE_PATH=$PWD/node_modules node --test ../../sdk/crawlee-utils.test.mjs` 全绿
3. curl 冒烟批量端点：batch 含 3 新 + 2 重复 → `added:3, duplicated:2`、计数 +3；list-and-lock-head 并发两次 → 认领集合无交集；fetchNext 连续两次不同 item
4. 真实 run：4 个 gov 执行器各小范围跑（endPage:1, maxItems:5）：日志无 `[error]`、数据集新行符合 schema、队列 pending 归零、902ea639 分流日志正确
5. 连续跑两次：runCounter 1→2（actor 级 KV 生效）、增量开启时第二次列表过滤后入队为 0
6. 最终 `data/actors/` 只剩 5 个生产目录 + sdk

## 验收标准（每阶段）

- A：build 通过 + 单测全绿 + 跑一次 902ea639 基线确认 sdk/ 三文件齐全、kv_actor_ 出现
- B：build 通过 + curl 冒烟 4 项全过
- C：每执行器小范围实跑无 error 日志、数据符合 schema
- D：目录清理完成、seed 同步、端到端清单全过
