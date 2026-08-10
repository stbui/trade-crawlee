# 招投标整站采集平台建设方案（区域集群版）

| 项 | 内容 |
|---|---|
| 文档状态 | **草案 v0.1**（待评审） |
| 日期 | 2026-08-10 |
| 产品 | trade-crawlee（自托管 Apify Console） |
| 技术基线 | NestJS + Drizzle ORM + SQLite + Crawlee v3（官方 SDK 直跑）+ Playwright 渲染 |
| 上位文档 | [vertical-crawler-platform-plan.md](vertical-crawler-platform-plan.md)（平台化规划 v0.1，L1 已建成） |
| 定位 | 上位文档的**行业垂直深化**：招投标领域区域集群建设方案 |

---

## 1. 背景与定位

### 1.1 背景

trade-crawlee 已建成平台底座（L1 单站点全链路生产可用）与政务平台（阶段 0-6）：

| 阶段 | 里程碑 | 结果 |
|---|---|---|
| 08-04~06 | 爬虫独立实体 + 多解析任务 + 分类标注 | `apify_crawler` / `parseTasks` / `categoryRules` 生产可用 |
| 08-09 | 浏览器渲染 | czggzy 361 页端到端验证 |
| 08-10 | 政务平台 0-5（模板建站/附件/质检/总览/调度） | gov-template / attachment / quality / run-scheduler 落地 |
| 08-10 | 阶段 6 行业垂直（招投标） | `/v2/gov/tenders` 4 端点 + 前端 `/apify/industry/tender` 台账页 + 存量回填 |

**已验证招投标站点**：永州公共资源交易（yz-ggzy，4 大类分类树）、郴州公共资源交易（czggzy，浏览器渲染）。

**当前形态判断**：单站采集全链路与招投标台账雏形已就绪，但仍是**站点制 + 台账制**——站与站之间无组织关系，同一条公告在省/市/县站重复入库，公告与公告之间无项目维度关联，数据只进不出（无开放 API / 无数据应用）。

### 1.2 定位

**招投标区域集群采集平台** = 面向「省-市-县多级公共资源交易/政府采购站点集群」的行业垂直平台，四个关键词：

- **区域集群**：多级站点有组织地接入（分级管理、区域树运营视图），跨站聚合去重。
- **项目聚合**：把散落的公告按「项目」维度重组（招标计划 → 招标公告 → 变更答疑 → 中标候选人 → 中标结果），形成项目全生命周期时间线。
- **开放输出**：数据通过规范 API + Webhook 订阅对外服务，支持第三方系统集成。
- **质量闭环**：采集质量可度量（命中率/空值率/跨站一致性/时延），改版与断采可预警。

### 1.3 与上位文档的关系

| 维度 | vertical-crawler-platform-plan v0.1 | 本文档 |
|---|---|---|
| 范围 | 通用垂直平台化（模板/自检/运营/附件/清理） | 招投标行业垂直深化（区域集群/项目聚合/开放 API/数据应用） |
| 架构 | 继承 L1 引擎，不动 | 继承 L1 + L2 平台化模块，全部复用 |
| 新增数据 | 模板/附件/运营列 | 区域三级列 + 项目表 + 去重列 |

**依赖说明**：本方案依赖上位文档的模板（gov-template 已落地）、附件（attachment 已落地）、质检（quality 已落地）、调度（run-scheduler 已落地）——这些模块直接复用，不在本文档范围内重复建设。

---

## 2. 现状盘点：招投标已建成能力

### 2.1 能力矩阵

| 能力域 | 已建成 | 代码位置 | 成熟度 |
|---|---|---|---|
| 爬虫实体（含 region 省列） | `apify_crawler`，含 `region`/`attachment_max_mb`/`template_id` | `crawler/`、`v2/crawlers.v2.controller.ts` | 生产 |
| 整站采集全链路 | Frontier + 快照 + 多解析任务 + 分类标注 + 浏览器渲染 | `crawl/`、`snapshot/`、`parse/` | 生产 |
| 招投标模板 | gov-template 场景 `tender`（招投标全量，交易公告解析） | `gov-template/templates.ts` | 生产 |
| 公告台账索引 | `apify_tender_item`：dataset_item_id 唯一、tender_no/type/publisher/publish_at/budget/win_amount，region 列 | `tender/tender-index.service.ts` | 生产 |
| 台账查询 API | `GET /v2/gov/tenders/items`（多维筛选+分页）、`export.xlsx` | `v2/tenders.v2.controller.ts` | 生产 |
| 项目时间线（按编号） | `GET /v2/gov/tenders/projects/:projectNo`（同一编号公告串成时间线） | 同上 | 生产 |
| 人工补关联 | `PUT /v2/gov/tenders/items/:itemId/project`（公告绑定编号） | 同上 | 生产 |
| 存量回填 | `crawl/tender-backfill.ts` 启动迁移：存量爬虫回填 template_id='tender' + region | `crawl/tender-backfill.ts` | 生产 |
| 台账前端 | `/apify/industry/tender`：统计卡 + 垂直爬虫表 + 公告台账多维筛选/时间线 Modal/补关联/导出 | `apify-fed/src/pages/industry/tender.tsx` | 生产 |
| 质量/附件/调度 | 质检引擎（run 后自动触发）、附件下载 worker、调度器 | `quality/`、`attachment/`、`run/run-scheduler.ts` | 生产 |

### 2.2 招投标垂直缺口（本文档的工程范围）

| # | 缺口 | 现状 | 影响 |
|---|---|---|---|
| T1 | **区域集群组织** | 站点只有 `region`（省）一维，无市/县/级别/上下级 | 无法按区域树运营，无法分级管理 |
| T2 | **跨站聚合去重** | 同一条公告在省/市/县站重复入库，无指纹去重、无主站优先 | 台账重复数据，统计失真 |
| T3 | **项目聚合** | 公告之间无项目维度关联，时间线仅靠项目编号精确匹配 | 无法形成项目全生命周期视图 |
| T4 | **开放 API / 订阅** | 仅台账查询 4 端点，无项目/企业/统计 API，无数据变更事件 | 数据无法对外服务 |
| T5 | **数据应用** | 仅台账表格 + 导出 | 无检索/报表/企业榜等增值应用 |
| T6 | **集群级质量** | 质检为单站维度，无跨站一致性、无区域覆盖率、无采集时延 | 集群整体质量不可见 |
| T7 | **规模化运维** | 站点逐个配置运维 | 数十站点后人工不可及 |

---

## 3. 架构设计

### 3.1 总体原则

**继承（不动）**：L1 引擎（crawl/parse/snapshot/frontier）、模板/附件/质检/调度模块、`/v2` API 规范（`{data}` 包裹、Bearer 鉴权、offset/limit 分页）。

**新增（行业深化原则）**：

1. **区域树由数据推导，不建组织表**：`apify_crawler` 增加 `city`/`county`/`site_level` 三列，区域树 = (region, city, county) 组合推导。SQLite 下避免引入站点分组表与成员关系表，运维简单、树形天然。
2. **去重键 = 内容指纹 + 标题归一化，主站优先**：正文归一化 sha256 + 标题去空白/全半角归一。命中即归入同一 dedup 组，组内按 site_level 优先（省 > 市 > 县）选主条目，其余标 duplicate 并关联主条目。
3. **项目聚合 = 多级匹配 + 显式状态机**：编号精确匹配（多前缀规则）→ 标题相似 + 金额一致 → 招标计划关联。聚合结果落 `apify_project` 表，可手动触发、幂等、可人工干预。
4. **开放输出复用现有基建**：API Token 鉴权复用 `api-tokens` 模块；Webhook 订阅复用 `webhook` 模块（新增事件类型）；导出复用 XLSX 管线。
5. **解析保持纯离线**：跨站去重与项目聚合都发生在索引层（`apify_tender_item` upsert 之后 / 定时批处理），不进入解析管线。

### 3.2 分层视图

```
┌─ 应用层 ── 区域站点总览 │ 项目视图 │ 企业视图 │ 统计报表 │ 检索        ← L3 新增
├─ 输出层 ── /v2/gov/tenders/* 查询 API │ Webhook 订阅（tender.* 事件）│ Token 鉴权
├─ 聚合层 ── 跨站去重（指纹+主站优先）│ 项目聚合引擎（多级匹配+状态机）     ← L3 新增
├─ 索引层 ── apify_tender_item 台账 upsert │ 质检触发器                   ← 已建成，扩展列
├─ 采集层 ── crawler 实体 │ Frontier │ 快照 │ parseTasks │ 附件 │ 调度    ← L1/L2 已建成，复用
└─ 数据层 ── apify_crawler(+区域列) / apify_tender_item(+去重列)
              / apify_project(新) / apify_project_item(新)
```

### 3.3 核心数据模型

**现有表扩展（存量零迁移，运行时 ALTER）**：

```text
apify_crawler 新增列
  city        text   -- 市级（如 永州市），region 保持省级
  county      text   -- 县级（可空）
  site_level  text   -- province / city / county，默认 province
  site_group  text   -- 运营分组（可空，如「湘南片」），非树形，仅统计维度

apify_tender_item 新增列
  content_hash  text  -- 正文归一化 sha256（去空白/HTML 标签/全半角后），跨站去重键
  dedup_group   text  -- 去重组 id（组内同源转载），主条目为组锚
  is_duplicate  integer default 0  -- 0=主条目 1=重复条目
  master_item_id text -- 主条目 dataset_item_id（is_duplicate=1 时有值）
  win_company   text  -- 中标企业（从中标公告抽取）
  bidder_companies text -- 候选企业 JSON 数组（从中标候选人公示抽取）
```

**新增表**：

```text
apify_project 项目聚合表
  id text PK (project_no 归一化哈希或 uid)
  project_no text UNIQUE    -- 归一化项目编号（去空格/全半角/括号统一）
  raw_no text               -- 原始编号展示
  title text                -- 项目名称（主条目标题，聚合后取最长/最早）
  region text               -- 项目所属地区（主条目 region）
  category text             -- 项目分类（工程建设/政府采购/产权交易…，从主条目分类）
  amount real default 0     -- 预算金额（从招标公告；多公告取 max）
  win_amount real default 0 -- 中标金额（从中标公告；取最新）
  stage text default 'tender' -- 项目阶段：plan/tender/change/bidder/win/failed（状态机推导）
  status text default 'active' -- active/merged（人工合并后原项目标 merged）
  item_count integer default 0 -- 关联公告数（冗余计数）
  source_crawler_id text
  created_at / updated_at text

apify_project_item 项目-公告关联表（一条公告可属于多个项目？否，v1 一公告一项目；但招标计划可拆多项目——见 R6）
  id text PK
  project_id text            -- 关联项目
  dataset_item_id text UNIQUE -- 公告条目（唯一：一公告只归一个项目）
  stage_type text            -- plan/tender/change/bidder/win/other（公告→阶段映射）
  stage_date text            -- 阶段日期（发布日）
  matched_by text            -- 匹配来源：exact_no / fuzzy / manual / plan_split
  created_at text

apify_project_dedup（可选，v1 不建）：跨站重复项目合并记录
```

### 3.4 关键流程

#### 流程 1：跨站去重（T2）

```
parse upsert apify_tender_item
  → 计算 content_hash（正文归一化 sha256；SPA 元数据条目用 标题+发布日+编号 归一化兜底）
  → 查同 hash / 同标题归一化 的既有行：
      ├─ 无 → 新组：dedup_group = 本条目 id，master_item_id = 本条目
      └─ 有 → 归入组：
              site_level 更高（省>市>县）或同级 fetched 更早 → 替换为主条目，旧主条目降级
              否则 → is_duplicate=1，master_item_id=组锚
  → 主条目保留全字段；重复条目仅保留 (dataset_item_id, dedup_group) 链路（查询侧默认过滤）
```

**规则**：
- 同组内重复条目不删除、不覆盖——保留溯源（哪个站先发/后发），查询默认 `is_duplicate=0`。
- 去重不影响 dataset（原始数据完整），只在台账索引层折叠。
- 手动触发：`POST /v2/gov/tenders/dedupe/run`（幂等重算）。

#### 流程 2：项目聚合（T3）

```
触发点：tender item upsert 后异步（复用质检 run 后触发模式）+ 定时批处理 + 手动
匹配管线（按序，命中即止）：
  L1 编号精确匹配：extractProjectNo 多前缀（项目编号/采购编号/招标编号/项目文号/项目号）
      → 已存在 project_no → 挂到该项目；否则建新项目（stage 由公告类型推导）
  L2 标题模糊匹配（无编号时）：标题去停用词（招标/公告/采购/项目…）后
      关键词交集 ≥ 2 且（金额一致或同 crawler 同栏目）→ 归并到最相似项目
  L3 招标计划拆分：计划公告含多项目（如「XX工程+YY工程」）→ 按标题段落拆分，
      以 计划→招标公告 标题相似归并（v1 保守：仅 计划→公告 单向，人工确认后生效）
  L4 人工：PUT /v2/gov/tenders/projects/:id/items（关联）+ 解除关联

公告→阶段映射（stage_type）：
  招标计划→plan；招标公告/交易公告→tender；变更答疑/更正→change；
  中标候选人→bidder；中标结果/成交→win；流标/废标/终止→failed
项目 stage 状态机：plan → tender → change(可回) → bidder → win/failed
  推导：存在 win 公告 → win；否则存在 bidder → bidder；…；存在 failed 且无后续 → failed
```

**规则**：
- 幂等：同一 (dataset_item_id) 唯一关联；重跑聚合只补新不删旧。
- 人工优先：`matched_by='manual'` 的关联不被自动聚合覆盖/改写。
- 聚合结果对查询侧透明：项目列表 = `apify_project`；项目详情时间线 = 关联公告按 stage_date 排序。

#### 流程 3：开放输出（T4）

```
对外数据流：采集/解析 → 台账索引 upsert（去重+聚合钩子）→ 事件发布 → Webhook 投递
事件类型（webhook 模块扩展，复用现有 delivery 机制）：
  tender.item.created        -- 新公告（含 is_duplicate 标记；默认只推主条目）
  tender.project.updated     -- 项目新增/阶段推进（stage 变化时触发）
鉴权：API Token（api-tokens 模块，Bearer 头），与 JWT 并存：JWT 管控制台，Token 管开放 API
查询 API（v2 规范）：
  GET /v2/gov/tenders/items        已有（扩展 city/county/is_duplicate 筛选、region 支持多值）
  GET /v2/gov/tenders/projects     项目列表（按 region/type/stage/时间/金额排序筛选）
  GET /v2/gov/tenders/projects/:id 项目详情（时间线 + 关联公告 + 金额 + 阶段）
  GET /v2/gov/tenders/companies    企业维度（中标榜/候选榜，按地区/时间聚合）
  GET /v2/gov/tenders/stats        统计报表（按 region/type/month 聚合的公告数/金额）
  GET /v2/gov/tenders/export.xlsx  已有，扩展项目/企业导出
```

#### 流程 4：集群质量（T6）

在现有质检（命中率/空值率/环比/疑似改版）之上，新增三个**集群级**指标：

| 指标 | 定义 | 告警规则 |
|---|---|---|
| 跨站一致性 | 同一 dedup_group 内关键字段（title/publishAt/tenderNo）不一致条目占比 | >5% 警告 |
| 区域覆盖率 | 区域树叶子站点「近 N 天无新公告」数 / 总数（断采检测） | 单站连续 2 个刷新周期 0 增量 → 告警 |
| 采集时延 | 公告发布到入库的延迟（publish_at → created_at，按 region 聚合 p95） | p95 > 24h 警告 |

数据来源：台账索引 + run 统计，`GET /v2/sites/overview` 扩展区域维度；前端区域站点总览页展示。

---

## 4. 模块拆解与验收标准

| 模块 | 内容 | 依赖 | 预估 | 验收标准 |
|---|---|---|---|---|
| **M1 区域分级** | crawler 加 city/county/site_level/site_group；`toV2Crawler` 映射器补字段；前端站点总览按区域树（region→city→county）分组统计；新建/编辑表单补区域字段 | — | 3 天 | 存量站点 region 保留、新增列默认值；区域树一屏看全站健康度 |
| **M2 跨站去重** | tender_item 加 content_hash/dedup_group/is_duplicate/master_item_id；upsert 去重逻辑（主站优先）；`dedupe/run` 手动触发；查询侧默认过滤重复；台账前端重复标记 | M1（site_level） | 4 天 | 同源转载公告折叠为 1 主条目 + N 关联；重复条目可追溯；主站优先规则正确；存量数据重算幂等 |
| **M3 项目聚合** | `apify_project`/`apify_project_item` 建表；匹配管线 L1-L4；公告→阶段映射 + 状态机；聚合触发器（upsert 后异步 + 定时 + 手动）；项目时间线 API 升级（by id + 阶段）；前端项目页（列表/详情/时间线/人工关联） | M2 | 1 周 | 永州站点跑通：公告自动归并项目，时间线按阶段排序；L1 精确匹配 100%，L2 模糊匹配可配置阈值；人工关联不被自动覆盖 |
| **M4 开放 API + 订阅** | projects/companies/stats API；Webhook 事件 tender.item.created / tender.project.updated；Token 鉴权开放 API；导出扩展 | M3 | 3 天 | 外部系统用 API Token 调全部查询 API；Webhook 收到事件且 payload 完整；投递失败重试沿用现有机制 |
| **M5 数据应用** | 多维检索（标题/编号/地区/类型/金额/时间）；统计报表页（趋势/地域分布/类型分布）；企业中标榜；台账页升级去重过滤 + 项目深链 | M3/M4 | 1 周 | 检索 3 秒内返回；报表与台账数字口径一致（同一 SQL 源）；企业榜可按地区/时间筛选 |
| **M6 集群质量** | 跨站一致性/区域覆盖率/采集时延三个指标；`sites/overview` 区域维度；总览页告警面板 | M2/M3 | 3 天 | 指标有数据有展示；断采站点在 2 个刷新周期内告警；一致性不一致条目可下钻到条目 |
| **M7 规模化运维** | 批量建站（模板 instantiate 批量表单：区域字段批量填）；区域调度（不同区域站点刷新时间分散）；运维面板（区域/站点/健康度/磁盘） | M1、依赖 gov-template | 3 天 | 一次提交建 5 个同区域站点；调度时间表可预览；面板覆盖全站 |

**依赖关系**：M1 → M2 → M3 顺序推进（去重依赖分级、聚合依赖去重）；M4 依赖 M3；M5/M6/M7 可并行（各自依赖 M1-M3 子集）。**里程碑**：M1+M2+M3 = 阶段 7（2 周，形成「集群台账 + 项目视图」核心）；M4+M5 = 阶段 8（1.5 周，形成对外输出）；M6+M7 = 阶段 9（1 周，形成集群运营闭环）。

---

## 5. 数据库变更汇总

```text
ALTER apify_crawler      + city/county/site_level/site_group（运行时 ALTER，存量零迁移）
ALTER apify_tender_item  + content_hash/dedup_group/is_duplicate/master_item_id
                         + win_company/bidder_companies
CREATE apify_project         （项目聚合主表）
CREATE apify_project_item    （项目-公告关联表，dataset_item_id UNIQUE）
```

**索引**：`apify_tender_item(content_hash)`、`apify_project(region, stage, created_at)`、`apify_project_item(project_id)`。

**约束**：所有新列带默认值；新表均含 created_at/updated_at；去重与聚合逻辑不触碰 dataset/快照原始数据。

---

## 6. 实施计划（阶段划分）

| 阶段 | 里程碑 | 内容 | 预估 | 验收红线 |
|---|---|---|---|---|
| 阶段 7 | 集群台账 + 项目视图 | M1+M2+M3 | 2 周 | 永州/郴州回归采集解析一次零影响；同源转载折叠正确；项目时间线跑通 |
| 阶段 8 | 对外输出 | M4+M5 | 1.5 周 | 开放 API 全端点 Token 鉴权可用；Webhook 事件可订阅；报表口径一致 |
| 阶段 9 | 集群运营 | M6+M7 | 1 周 | 区域树总览 + 三指标告警 + 批量建站 + 区域调度 |

**贯穿验收红线**：
1. 现有站点（wuhan/yz/czggzy）回归采集 + 解析一次，数据零迁移、引擎零重构。
2. 数据库只新增表/列，不修改现有表结构与语义。
3. 解析模块始终保持零网络请求。
4. 去重/聚合全部可手动触发、全部幂等、全部可回滚（重算不删数据）。
5. 人工操作（补关联/解除关联）永远优先于自动聚合。

---

## 7. 风险与决策点

| # | 风险/决策 | 说明 | 建议 |
|---|---|---|---|
| R1 | 去重误伤 | 正文相似但非同源的公告（模板站生成页）可能被误折叠 | content_hash 用「正文 + 标题 + 发布日」复合；仅命中完整 hash 才折叠；标题归一化匹配仅作候选，人工确认组 |
| R2 | SPA 元数据条目无正文 | yz 站点 SPA 链接只有元数据，无法算正文指纹 | 用「标题归一化 + 发布日 + 编号」组合键兜底；仍无编号则标题归一化单键 |
| R3 | 标题模糊匹配误归并 | L2 关键词交集可能把不同项目归到一起 | 阈值保守（交集 ≥2 且金额一致或同栏目）；L2 结果只建「候选关联」不自动落库？——**决策点**：v1 自动落库但标记 `matched_by='fuzzy'` 可一键解除 |
| R4 | 招标计划拆分复杂度 | 计划→多项目拆分规则难穷举 | v1 保守：计划公告整体入项目（`stage=plan`），不拆；后续 v2 按标题段落拆分（L3 预留接口） |
| R5 | 跨站去重性能 | 每 upsert 全表查 content_hash | content_hash 加索引；upsert 频率不高（公告日增量千级），SQLite 可承受；如放大到万级再考虑批量重算任务 |
| R6 | 一公告多项目 | 某些公告（框架协议/集中采购）可能对应多项目 | v1 一公告一项目（UNIQUE 约束）；如出现真实多项目场景，`apify_project_item` 解除 UNIQUE 改关联表——**决策点**：v1 保持简单 |
| R7 | 项目编号多种写法 | 同一项目编号不同站写法不同（全半角/括号/前缀） | 归一化规则：去全半角、去空格、括号统一、前缀白名单截取；归一化函数集中管理、单测覆盖 |
| R8 | 开放 API 安全 | 开放 API 暴露数据 | 只读 API + Token 鉴权（可吊销）；导出限流；查询参数白名单校验；不暴露 dataset 原始内容（只出索引层字段） |
| R9 | 数据应用口径 | 报表与台账数字不一致 | 报表与台账共用同一查询函数（`queryItems`/`queryProjects` 聚合），禁止独立 SQL |

**开放问题（需产品确认）**：

1. 区域树是否需要「站点合并」能力（两站实为一站新旧域名）？v1 建议不做，去重层已能折叠数据。
2. Webhook 事件是否需要支持「按 region/类型过滤」的订阅条件？（webhook 模块现有条件字段可扩展，v1 给全局事件 + 条件过滤）
3. 企业维度（中标榜）的法人/注册资本等企业画像数据是否需要（v1 只做企业名聚合，不做工商画像）。

---

## 8. 附录

### 8.1 归一化规则（内容指纹 / 项目编号共用）

```text
normalizeText(s)      = 去 HTML 标签 → 全半角统一 → 去空白（含换行）→ 小写
contentHash(item)     = sha256(normalizeText(body || title+date+no))
normalizeProjectNo(s) = 去全半角 → 去空格 → 括号统一 → 前缀白名单截取（项目编号/采购编号/招标编号/项目文号/项目号）
```

### 8.2 与上位文档演进对照

| vertical-crawler-platform-plan v0.1 | 本文档 |
|---|---|
| L1 单站点全链路 | 继承（不动） |
| L2 模板/自检/运营视图/附件/清理 | 继承（gov-template/quality/attachment 已落地；清理任务不在本文档范围） |
| L3 规模化（对象存储/Webhook/代理池） | **Webhook 数据变更事件在本方案 M4 落地**（事件类型 tender.*） |
| —（无行业垂直规划） | **招投标区域集群 + 项目聚合 + 开放 API + 数据应用（本文档新增）** |

### 8.3 可执行架构 Prompt（供后续编码会话使用）

> 以下 Prompt 可在编码会话中直接粘贴，10 部分完整约束：

```markdown
## 1. 项目背景
在 trade-crawlee（NestJS + Drizzle + SQLite + React 19 + AntD 6）上建设招投标区域集群采集平台，
承接 docs/tender-regional-platform-plan.md 阶段 7-9：区域分级、跨站去重、项目聚合、开放 API、数据应用、集群质量。

## 2. 目标用户
省市县公共资源交易中心运营人员、数据使用方（第三方系统/分析团队）、平台管理员。

## 3. 核心需求（按优先级）
1) 区域分级：crawler 加 city/county/site_level/site_group，区域树运营视图
2) 跨站去重：content_hash 指纹 + 主站优先折叠，查询默认过滤重复
3) 项目聚合：apify_project 表 + 多级匹配 + 阶段状态机 + 时间线
4) 开放 API：projects/companies/stats + Webhook 事件 + Token 鉴权
5) 数据应用：检索/报表/企业榜
6) 集群质量：跨站一致性/区域覆盖率/采集时延三指标

## 4. 架构设定
模块化单体扩展（延续现有，不微服务）；前后端分离；区域树由数据推导不建组织表；
去重/聚合在索引层（apify_tender_item 之后），解析保持纯离线。

## 5. 技术约束
NestJS 11 + Drizzle ORM + SQLite/Turso；前端 React 19 + AntD 6 + Refine + React Router 7；
API 走 /v2 规范（{data} 包裹、Bearer JWT 管控制台 + API Token 管开放 API、offset/limit 分页）；
数据库只新增表/列，运行时 ALTER，存量零迁移；文件命名/组件规范见 .claude/rules/react.md。

## 6. 非功能需求
去重/聚合幂等可重算可回滚；人工操作优先于自动；报表与台账同 SQL 源；
开放 API 只读 + Token 可吊销 + 参数白名单；性能：台账日增量千级 SQLite 直查。

## 7. 实施计划
按模块 M1→M7 顺序（依赖：M1→M2→M3→M4；M5/M6/M7 并行），每模块独立验收（见方案 §4）。

## 8. 输出要求
每模块：schema 变更（drizzle）+ service + v2 controller + 前端页面/组件 + 单测（归一化函数必测）；
模块完成即运行验证（db:push + 启动 + 接口冒烟）。

## 9. 验收标准
阶段 7：永州/郴州回归零影响、去重折叠正确、项目时间线跑通；
阶段 8：Token 鉴权 API 全通、Webhook 事件可用、报表口径一致；
阶段 9：区域树总览 + 三指标告警 + 批量建站 + 区域调度。
全阶段：存量数据零迁移、解析零网络请求、引擎零重构。

## 10. 限制条件（不要做）
不要微服务/Kafka/Redis/ES（当前规模不需要，且用户已否决）；不做 OCR/JS 逆向；
不做企业工商画像（v1 只做企业名聚合）；不做招标计划拆分（v1 计划整体入项目）；
不引入新前端框架/状态库；不改 L1 引擎（crawl/parse/snapshot/frontier）；
不重复实现已落地模块（模板/附件/质检/调度直接复用）。
```
