# 整站采集独立实体化 + 引擎收敛重构计划

## Context

用户反馈"整站采集与执行器采集混乱、流程不清晰"。调研确认根因：

1. **四套执行引擎共存**（run.service.ts:742-794）：site 整站爬虫 / crawlee 官方 SDK 子进程 / ScraperService 进程内 / 自定义代码子进程，靠 `hasXPathSelectors` 内容嗅探分流，同一配置可能跑进不同引擎
2. **site 模式寄生在 actor 上**：`sourceType='html' + httpTemplate.mode='site'`（seed 模板建出），与普通 Actor 共用 17 个详情 tab、acts CRUD、run 编排
3. **配置与运行两套体系并行**：site 配置存 httpTemplate，但所有运行按钮传 `{input:{}}`；input 页按 inputSchema 渲染，三者互不相通
4. **数据流断裂**：site run 挂 per-run 空 dataset，解析产物写到 actor 级固定 `results-<actorId>`（parse.service.ts:65-78）
5. **无校验**：sourceType 仅 `@IsString()`（actor.dtos.ts:19），template.mode 无白名单
6. **已知断链 bug**：task 运行 POST /v2/tasks/:id/run 404（正确 /v2/actor-tasks/:id/runs）；run-detail 重试 fromStart 被后端丢弃

**已确认决策**（用户选定）：
- 引擎收敛 = **配置显式声明**（删嗅探分流，sourceType 枚举 + mode 白名单，配置即引擎）
- site **独立成 apify_crawler 实体**
- 范围 = **后端 + 前端 UX 全量**

## 核心设计决策

- **crawler.id 沿用原 actor.id**：快照文件路径 `data/snapshots/<siteId>/`、`apify_snapshot/apify_site_url.site_id` 存量数据、固定 dataset 名 `results-<actorId>` 全部零迁移
- **apify_run 加 `crawler_id` 列**，不建独立 run 表：复用日志/SSE/中止/超时/finishRun/stats/webhook 全套基础设施。crawler run 写 `actor_id='' + crawler_id=<id>`（NOT NULL 只禁 NULL 不禁空串；finishRun/markAborted 对空 actor_id 天然安全）。apify_dataset 同加 crawler_id 列
- **crawler run 的 dataset_id 直接挂固定 dataset `results-<crawlerId>`**：run 详情页 dataset 展示/下载/items_count 校准天然正确，保留跨 run 幂等积累语义
- **迁移落点**：database.service.ts 三段式幂等迁移（TABLE_SQLS / ALTER_MIGRATIONS / 数据回填段，已有先例 database.service.ts:251）

## 分阶段实施

### Phase 0：断链修复 + 校验骨架（先行止血，独立交付）

- `apify-fed/src/pages/task-detail/index.tsx:52`：`/tasks/${taskId}/run` → `/actor-tasks/${taskId}/runs`；响应解包改 `result?.data?.id`
- `apify-service/src/v2/acts.v2.controller.ts:106`：透传 `fromStart`
- 新增 `apify-service/src/actor/engine-config.ts`：纯函数 `validateEngineConfig(sourceType, httpTemplate)` + `resolveEngine(sourceType, template)`（sourceType 枚举 `script|crawlee|http|html|browser|list-detail`；mode 白名单 `undefined|http|html|browser|list-detail`，site → 400 提示迁移；cheerio 拒绝）
- `actor.dtos.ts` sourceType 加 `@IsIn([...])`；`actor.service.ts` saveActor/updateActor 调 validateEngineConfig
- 验收：npm test 绿；task 运行可用；非法 sourceType/mode=site 返回 400

### Phase 1：数据模型 + 启动迁移

- `schema.ts`：新增 `apifyCrawlerTable`（id/name/description/start_urls/allowed_domains/sitemap_url/respect_robots/per_host_delay_ms/max_concurrency/max_pages_per_run/refresh_interval_days/timeout_sec/retry_config/snapshot_policy/parse_rules/proxy_urls/browser_config/status/default_dataset_id/total_runs/last_run_at/last_run_status/created_by/created_at/updated_at，JSON 字段 text 存储，字段映射自 crawl/site-config.ts SiteConfig + parseRules）；apify_run/apify_dataset/apify_snapshot/apify_site_url/apify_webhook/apify_task 各加 `crawler_id TEXT DEFAULT ''`
- `database.service.ts`：TABLE_SQLS 加建表；ALTER_MIGRATIONS 加 6 条幂等 ADD COLUMN；新增数据回填段（幂等，SELECT 判空）：扫 `apify_actor WHERE http_template LIKE '%"mode":"site"%'` → 建 crawler（id 沿用）→ 回填 snapshot/site_url 的 crawler_id → 归位 run/dataset（actor_id='' + crawler_id）→ 迁移 webhook → `source_type='cheerio'→'html'` → 删除旧 site actor（注：deleteActor 会 cleanupWorkspace，site-crawlee-main.js 运行时重建，无碍）
- 新增 `crawl/crawler-migration.ts` 纯函数（site actor JSON → crawler 行映射）
- `actor.service.ts`：ACTOR_TEMPLATES 移除 site-crawler 模板（678-733）
- 验收：重启幂等迁移成功；存量 site actor 变 crawler；快照/URL/run 数据归位；无 mode=site actor 残留

### Phase 2：Crawler 领域 CRUD

- 新增 `crawler/crawler.service.ts`（CRUD + mapCrawler + validateCrawlerConfig 复用 site-config.ts 思路）+ `crawler.dtos.ts` + `crawler.module.ts`
- 新增 `v2/crawlers.v2.controller.ts`：GET/POST /v2/crawlers、GET/PUT/DELETE /:id、GET /:id/runs（调 getRunList({crawlerId})）、POST /:id/runs（Phase 3 接线，先占位 501）
- `v2.module.ts` 注册
- 验收：curl CRUD 全通过；非法配置 400；runs 过滤正确

### Phase 3：执行引擎剥离与收敛（核心）

- `run.service.ts`：
  - 新增 `executeCrawlerRun(crawlerId, input, triggerType)`：读 crawler → concurrency slot（crawlerId 作 key）→ getOrCreate 固定 dataset（results-<crawlerId>，run.dataset_id 挂它）→ 建 run 记录（actor_id='' + crawler_id）→ runSiteCrawler 主体改造为接收 crawler 对象（mode 分流/parse-only/crawl-only/full/timeoutSec/onBeforeFinish 逻辑不变）
  - `executeActor`：删 site 分支（残留 mode=site 抛错提示）；crawleeCompatible 改 `sourceType==='crawlee' && mode∈{http,html}`（删 hasXPathSelectors 1396-1408）；isScraperMode 去 cheerio
  - `getRunList/getRunById`：leftJoin crawler 表补名字 + crawlerId filter
  - fromStart 消费：crawler run 时先 `frontierService.resetForFullCrawl`
- `sites.v2.controller.ts`：parse/cleanup 数据源切 crawlerService，守卫改 crawler 存在性校验；保留 /v2/sites 为 deprecated 别名（URL 参数不变，因为 id 沿用）
- `parse.service.ts`：runParsePhase 参数 actor → 通用 `{id, ...}`，`results-${id}` 命名不变
- 验收：五类 actor 行为与改造前一致（存量 spec 回归）；crawler 四模式可用；run 详情 dataset 正确；/v2/sites 别名兼容

### Phase 4：前端 Crawler 页面

- 新增 `pages/crawlers/`：`index.tsx`（列表，参照 actor-list）、`detail.tsx`（Tabs：配置/快照/URL 队列/运行记录，运行按钮 Dropdown 四模式 → POST /v2/crawlers/:id/runs `{input:{mode}}`）、`config.tsx`（迁移 SiteConfigPanel，数据源改 crawler、端点改 /v2/crawlers/:id）、`snapshots.tsx`/`frontier.tsx`（迁移 actors/ 同名页，端点 /v2/sites/ → /v2/crawlers/）
- `routes/index.tsx`：crawlers、crawlers/new、crawlers/:crawlerId（children 四个 tab）
- `types/index.ts` 加 Crawler 接口；`providers/resources.ts` 注册；`layouts/apify-layout.tsx` 菜单加"爬虫"
- `actor-detail/index.tsx`：TAB_PATHS 移除 snapshots/frontier；新建页 TEMPLATES 加"整站爬虫"卡（跳 /apify/crawlers/new）
- `actors/source/index.tsx`：删 240-243 site 分支；SiteConfigPanel 原文件 Phase 5 移除
- 验收：手动 E2E——新建 crawler → 增量采集+解析 → 快照/URL 队列推进 → dataset 有条目 → 运行记录正确；普通 actor 无快照/队列 tab

### Phase 5：生态对齐 + 收尾 + 文档

- `webhook.service.ts` deliverSnapshotChanged 支持 crawler_id；`schedule.service.ts` + `tasks-schedules.v2.controller.ts` actions 支持 `{type:'run_crawler', crawlerId, input}`；task 支持 crawlerId
- 收尾：确认 /v2/sites deprecated 别名（文档标注）；移除 SiteConfigPanel 原文件
- `CLAUDE.md`：补"入口 → 引擎 → 产物"对照表
- 验收：crawler 定时触发/任务运行/webhook 全通；crawler run"从头重试"重置 frontier

## 风险与规避

- **sha256 全局唯一索引跨 crawler 撞车**（低概率）：保持索引，文档标注
- **deleteActor cleanupWorkspace 误删**：site-crawlee-main.js 运行时重建，无碍；迁移顺序先回填后删除
- **run 列表无名行**：crawler leftJoin 补名字（Phase 3）
- **concurrency 槽位冲突**：crawlerId 作 key
- **前端 run-detail input 渲染**：crawler run 按原始 JSON 显示（无 inputSchema）
- **db:push 双轨**：主路径启动幂等迁移；schema 改动后跑 db:generate 同步 drizzle/ 目录

## 验证

- 后端：`cd apify-service && npm test`（jest，spec 全部 mock 直 new Service）；存量 spec（parse/parsing-core/parse-rules/snapshot/frontier/robots）回归即"行为不变"证据；新增 engine-config.spec / crawler-migration.spec / crawler.service.spec
- 前端：`cd apify-fed && npm run typecheck && npm run build`
- 手动：Phase 4 验收清单逐条；回归五类 actor 各跑一次对比产物
