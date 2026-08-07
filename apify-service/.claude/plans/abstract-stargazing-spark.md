# 整站采集多解析任务（parseTasks）改造

## Context

用户两步架构：第一步整站全量采集（快照落盘 + 菜单分类打标签，已实现，本计划不动）；第二步**同一爬虫的存量快照可按多个"解析任务"分别抽取不同场景数据**——如"通知公告"（标题/正文/发布时间）、"招投标"（更多字段）——各任务独立规则、独立 dataset。

现状：`apify_crawler.parse_rules` 单数组 → `runParsePhase` 写死固定 dataset `results-<crawlerId>`；采集 run 后自动解析。

**用户决策**：
1. 规则编辑器：每任务一个 JSON 文本框（沿用现有 parseRules JSON 编辑习惯）
2. 编排：**仅手动按任务触发解析**——采集 run（incremental/full/crawl）只抓快照不再自动解析；解析只在快照页对选中任务手动触发（`mode:'parse'` + `tasks:[id]`）。这是行为变更，老爬虫（yz/wuhan）增量 run 后不再自动出数据，需手动触发。

## 数据模型

### 1. `apify_crawler.parse_tasks` 新列（JSON text，权威配置）

```ts
interface ParseTask {
  id: string;               // [A-Za-z0-9_-]，crawler 内唯一；'default' 保留给旧规则
  name: string;
  description?: string;
  enabled?: boolean;        // 缺省 true
  urlPattern?: string;      // 正则过滤快照 URL（可选）
  categoryPatterns?: string[]; // 前缀匹配快照 category（可选）
  rules: ParseRule[];       // 与现有 parse-rules.ts 结构完全一致
}
```

- 迁移（幂等，`database.service.ts` runInit 内，仿 site-actor 迁移模式）：`parse_tasks IS NULL OR parse_tasks=''` 的行 → 写入 `[{id:'default', name:'默认解析', rules: parseRules 解析值或 []}]`。列无默认值（存量行 NULL），schema.ts 默认 `'[]'` 仅影响全新库。
- `parse_rules` 列保留为只读兼容：`mapCrawler` 仍返回；**更新时镜像**——写 parseTasks 时把 `default` 任务的 rules 同步回 parse_rules（旧读取方/`sites.v2 parseSiteConfig` 一致）；`PUT {parseRules}`（旧 ParseRulesModal 等）→ 合并进 `default` 任务（无则创建）。

### 2. 新表 `apify_parse_state`（每快照×每任务解析状态）

```
id TEXT PK, snapshot_id TEXT NOT NULL, task_id TEXT NOT NULL,
crawler_id TEXT NOT NULL DEFAULT '',
status TEXT NOT NULL DEFAULT 'pending',   -- pending|done|skipped|failed
dataset_id TEXT DEFAULT '', dataset_item_id TEXT DEFAULT '',
error TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT ''
UNIQUE(snapshot_id, task_id)；INDEX(task_id, status)；INDEX(crawler_id, task_id, status)
```

- **惰性 pending**：任务无状态行 = pending（免回填存量快照）。
- 存量 `apify_snapshot.parse_status` 列保留为 **task 'default' 的镜像**：`runParseTask` 处理 default 任务时双写（parse_state + updateParseStatus），保证 stats/无 taskId 查询/旧 UI 兼容。
- 清理钩子：`cleanupByPolicy` 删快照前删其 parse_state 行；`deleteCrawler` 按 crawler_id 删。

### 3. 数据集命名

- task `'default'` → `results-<crawlerId>`（保 run 详情页联动）
- 其他任务 → `results-<crawlerId>-<taskId>`
- `run.dataset_id` = **展示 dataset**：解析开始时解析一次（default 任务存在→其 dataset；否则第一个 enabled 任务），getOrCreate + 回写 run（复用现有 82-97 逻辑）。多任务写入不触碰 run 行；`finishRun` items_count 仍按展示 dataset 校准（已知限制：多任务合计需另行映射表，超出本计划范围）。

## 后端改动

### `src/database/schema.ts`
- `apifyCrawlerTable` 加 `parse_tasks: text('parse_tasks').default('[]')`（parse_rules 之后）
- 新增 `apifyParseStateTable`（如上述 DDL，放 apifySnapshotTable 后）

### `src/database/database.service.ts`（运行时 DDL，与 db:push 双轨）
- TABLE_SQLS：crawler CREATE 加 `parse_tasks TEXT NOT NULL DEFAULT '[]'`；新增 apify_parse_state CREATE TABLE IF NOT EXISTS
- MIGRATION_SQLS：三个 `CREATE [UNIQUE] INDEX IF NOT EXISTS`
- ALTER_MIGRATIONS：`{ table:'apify_crawler', column:'parse_tasks', sql:'ALTER TABLE apify_crawler ADD COLUMN parse_tasks TEXT' }`（无默认值 → 存量行 NULL）
- runInit 末尾：parse_rules → parse_tasks 幂等回填（见数据模型 1）

### `src/crawl/crawler-migration.ts`
- `crawlerToSiteHttpTemplate`：入参加 `parseTasks?: unknown[]`，输出加 `parseTasks`（与 parseRules 平级）
- 新增纯函数 `buildDefaultParseTask(parseRules: unknown[]): unknown` → `{id:'default', name:'默认解析', rules}`（迁移与 create/update 合并逻辑复用，可测）

### `src/crawler/crawler.dtos.ts`
- Create/UpdateCrawlerDto 加 `@IsOptional() @IsArray() parseTasks?: unknown[]`

### `src/crawler/crawler.service.ts`
- `mapCrawler`(~132)：加 `parseTasks`（`safeJson(row.parse_tasks, [])`，NULL 容忍）
- `createCrawler`(~234)：`parse_tasks` = data.parseTasks ?? buildDefaultParseTask(parseRules) ?? '[]'；调 `validateParseTasks`
- `updateCrawler`(~281)：合并规则——`parseTasks !== undefined` → 写 parse_tasks + 镜像 default 任务 rules 到 parse_rules；否则 `parseRules !== undefined` → upsert 进 default 任务后写 parse_tasks（旧列照写）
- `deleteCrawler`(~298)：加 `DELETE FROM apify_parse_state WHERE crawler_id=?`

### `src/v2/crawlers.v2.controller.ts`
- `toV2Crawler` 加 `parseTasks`；snapshots 端点(~206)透传 `taskId` query

### `src/snapshot/snapshot.service.ts`
- `SnapshotRow` 加可选 `parseTaskStatus?/parseTaskError?`
- `listSnapshots` 加 `taskId?`：有则 `leftJoin(apifyParseStateTable, and(snapshot_id, task_id))`，有效状态 = `COALESCE(state.status,'pending')`，parseStatus/parseFailedIncluded 条件作用于该表达式，select 带出 state.status/error（rows 与 total 查询同 join）；mapRow 填新字段
- 新增 `upsertParseTaskState(id, taskId, crawlerId, status, extra?)`：`insert().onConflictDoUpdate({target:[snapshot_id,task_id], set:{...}})`，失败隔离不抛
- `cleanupByPolicy`：删快照前先删其 parse_state 行

### `src/parse/parse.service.ts`（核心重构）
- 新类型 `ParseTaskConfig` + `resolveParseTasks(raw, requestedIds?)`：容错解析（复用 parseParseRules 的字段清洗）、`enabled!==false` 过滤、requestedIds 收窄（未知 id → logger.warn 跳过）；空结果 → 记日志返回零统计（无任务边缘）
- `runParsePhase` 改为：resolve 任务 → 展示 dataset 解析（H2，单次回写 run.dataset_id）→ 逐任务 `runParseTask` 循环，每任务日志含 task.name，聚合返回 `ParsePhaseResult`
- `runParseTask(task, ...)`：现有 104-139 扫描循环，`listSnapshots({siteId, taskId: task.id, parseStatus: full?undefined:'pending', parseFailedIncluded: !full, cursor, orderById, limit:100})`；`taskDatasetId` = default→展示 dataset，否则 getOrCreate(`results-<id>-<taskId>`)
- `parseOne` 加 task 上下文：
  1. 任务过滤（matchRule 前）：urlPattern 正则 test(row.url)；categoryPatterns 前缀匹配（空列表=不限）；不匹配 → upsertParseTaskState('skipped', {error:'不匹配任务过滤'}) + default 镜像 → 返回 skipped
  2. 现有逻辑不变（list→frontier 回注 / fields 抽取 / _meta / hasValue）
  3. 写路径：`appendDatasetItem(taskDatasetId, item, runId)` → `upsertParseTaskState('done', {dataset_id, dataset_item_id})`；skipped/failed/异常路径同样 upsert；**task.id==='default' 时同步 updateParseStatus**（现有 1:1 语义）
- 返回统计保留 total/done/skipped/failed/newItems/duplicateItems/linksFound 聚合

### `src/parse/parse-rules.ts`
- 新增 `validateParseTasks(raw): string[]`：任务级校验（id 格式/重复、rules 数组），逐任务复用 validateParseRules

### `src/run/run.service.ts`
- `runSiteCrawler`(~1493)：**行为变更**——crawl 各模式完成后不再自动 runParse（移除 onBeforeFinish 组合中的 parse 调用，仅 parseOnly 走 runParse 路径；crawlOnly 不变）

### `src/crawl/crawl.service.ts`
- `getSiteStats`(~720)：加 `snapshots.parseTasks: {[taskId]: {pending,done,failed,skipped}}`（parse_state 按 crawler_id GROUP BY task_id,status）；原 parseStatus 聚合保留（default 镜像）

## 前端改动（apify-fed）

### `types/index.ts`
- 新增 `ParseTask` 接口；`Crawler.parseTasks: ParseTask[]`

### 新 `pages/crawlers/ParseTasksEditor.tsx`（共享组件）
- 任务卡片列表：name Input、id Input（已建任务禁用）、enabled Switch、description Input、urlPattern Input、categoryPatterns Select mode="tags"、rules `<Input.TextArea>`（monospace JSON，校验为数组）、删除按钮；工具栏「新增任务」（预填一条 fields 型规则，id 自动 `task-<n>`）
- props `{ tasks, onChange }`；任务级 JSON 校验错误就地展示

### `pages/crawlers/config.tsx`
- 删除 parseRulesText state(84) 与其保存块(117-131)；站点配置卡后加「解析任务」卡用 ParseTasksEditor
- PUT body：加 `parseTasks`；`parseRules` = default 任务 rules（H3 兼容镜像）

### `pages/crawlers/snapshots.tsx`
- 任务 Selector（来自 crawler.parseTasks，默认第一个任务）；快照请求带 `taskId`，状态列/筛选下拉/统计卡读 `parseTaskStatus` + `stats.parseTasks[taskId]` 计数
- 「触发解析/全量重放」(197-216) 发 `{input:{mode:'parse', full, tasks:[选中任务]}}`
- `hasRules` 门控(370-383)：全部任务 rules 为空 → 提示去配置页
- `ParseRulesModal`(490) 移除，入口改为跳到配置页

### `pages/crawlers/detail.tsx` / `pages/run-detail/index.tsx`
- 不改（RUN_MODES 与 run.dataset_id 联动保持不变）

## 边界情况

- `parse_tasks: []`（用户清空）→ 解析 run 记「无解析任务」返回零，快照保持 pending（惰性状态天然覆盖）
- `input.tasks: ['ghost']` → warn 跳过；`['a','ghost']` → 只跑 a
- `{mode:'parse', full:true, tasks:['b']}` → 仅任务 b 全量重放；upsert 覆盖旧状态；dataset 幂等去重不堆积
- 用户删掉 default 任务 → 展示 dataset = 第一个 enabled 任务；`results-<crawlerId>` 不动
- 计划任务 run_crawler：input 透传，无 tasks → 跑全部 enabled
- 老爬虫无 parse_tasks → 启动迁移生成 default 任务 → 快照页选中 default 即旧行为
- 跨任务 list 规则重复发现链接 → enqueueUrls 唯一索引天然去重

## 实施顺序

1. schema.ts + database.service.ts（列/表/索引/迁移）——无行为变更
2. 传输层：crawler-migration.ts、crawler.service、DTOs、toV2Crawler
3. snapshot.service（join + upsert + 清理钩子）+ getSiteStats
4. parse.service 重构 + parse-rules validateParseTasks
5. run.service 移除 crawl 后自动解析
6. 前端：types → ParseTasksEditor → config.tsx → snapshots.tsx
7. 测试

## 验证

- **单测**：parse.service.spec 扩展——双任务写两个 dataset、urlPattern/categoryPatterns 过滤→skipped、parse_state upsert 带 task_id、default 镜像调 updateParseStatus、input.tasks 收窄、full/incremental 扫描带 taskId；crawler-migration.spec——crawlerToSiteHttpTemplate 带 parseTasks、buildDefaultParseTask；snapshot.service.spec——taskId join（缺行= pending、过滤、total 一致）
- **手动 curl**：双任务爬虫（通知公告/招投标）→ `{mode:'crawl'}` 只抓不解析 → `GET /snapshots?taskId=<a>` 看任务态 → `{mode:'parse', tasks:['<b>']}` 只解析 b → 两个 dataset `results-<id>`/`results-<id>-<taskB>` 各自有数据 → `stats.parseTasks` 计数 → 全量重放单任务幂等 → 旧 `PUT {parseRules}` 仍改 default 任务
- **UI**：config 任务编辑器往返保存、快照页任务选择器 + 统计卡 + 按任务触发解析、默认任务视图与改造前一致
