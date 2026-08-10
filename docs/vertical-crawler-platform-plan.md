# 通用垂直整站爬虫平台构建方案

| 项 | 内容 |
|---|---|
| 文档状态 | **草案 v0.1**（待评审） |
| 日期 | 2026-08-09 |
| 产品 | trade-crawlee（自托管 Apify Console） |
| 技术基线 | NestJS + Drizzle ORM + SQLite + Crawlee v3（官方 SDK 直跑模式）+ Playwright 渲染 |
| 上位文档 | [prd-whole-site-snapshot-crawler.md](prd-whole-site-snapshot-crawler.md)（PRD v0.4，两模块架构已落地） |

---

## 1. 背景与定位

### 1.1 背景

trade-crawlee 的整站采集能力自 2026-08 起连续演进，已从「Actor 的 site 模式」成长为独立平台底座：

| 时间 | 里程碑 | 结果 |
|---|---|---|
| 08-04 | PRD v0.4：抓取与解析解耦的两模块架构 | 架构定稿 |
| 08-05/06 | 爬虫独立实体 `apify_crawler`（不再寄生 actor） | 表 + `/v2/crawlers/*` + 启动迁移 |
| 08-06 | 多解析任务 `parseTasks`（每任务独立规则/过滤/dataset） | `apify_parse_state` 惰性状态、采集不再自动解析 |
| 08-06 | 菜单分类标注 `categoryRules`（URL 栏目码推导） | 三层落点（frontier/snapshot/item） |
| 08-09 | 浏览器渲染（Playwright SPA 渲染 + 降级静态） | czggzy.czs.gov.cn 361 页端到端验证 |

**已验证站点**：武汉财政（wuhan）、永州公共资源交易（yz-ggzy）、郴州公共资源交易（czggzy）。

**当前形态判断**：单站点能力已完整（采集 → 快照 → 离线解析 → 调度全链路），但仍是「站点制」——每接入一个新站点，都要人肉配置起始 URL、域名白名单、抓取策略、多套解析任务、分类规则，然后反复真抓真调。**引擎层通用，接入层不通用**。

### 1.2 定位

**通用垂直整站爬虫平台** = 面向垂直行业站点（政务公开、公共资源交易、招标采购、政策法规、通知公告等）的「采集 → 快照资产化 → 离线解析 → 数据沉淀」平台化产品。三个维度：

- **通用**：引擎与业务规则彻底解耦。任何页面形态符合「栏目列表 + 详情页」的站点，配置即接入，零代码。
- **垂直**：沉淀行业知识为资产——站点模板（完整配置快照）、规则集模板、分类体系模板、命中率自检，新站点 10 分钟接入。
- **平台**：多站点统一运营（列表/健康度/磁盘/统计）、规则资产复用、采集/解析/调度/通知全链路运维。

### 1.3 与既有 PRD 的关系

PRD v0.4 解决「单站点抓取与解析耦合」的结构性问题，其两模块架构（模块 A 爬虫 / 模块 B 离线解析）**已全部落地**。本文档不做架构推翻，在其之上做平台化规划，新增三个维度：

| 维度 | PRD v0.4 | 本文档 |
|---|---|---|
| 架构 | 两模块解耦（已落地） | 继承，不动引擎 |
| 单站点能力 | 采集/快照/解析/调度 | 继承 |
| 通用化 | 无 | 站点模板 + 行业预设 + 规则自检 |
| 资产化 | 快照资产化（已落地） | + 规则资产、模板资产、附件资产 |
| 运营化 | 单站点页面 | + 多站点运营视图、健康度、全平台统计 |

---

## 2. 现状盘点：已建成能力

### 2.1 能力矩阵

| 能力域 | 已建成 | 代码位置 | 成熟度 |
|---|---|---|---|
| 爬虫实体 CRUD | `apify_crawler` 21 字段、`/v2/crawlers/*`、启动迁移（site actor → crawler） | `crawler/crawler.service.ts`、`v2/crawlers.v2.controller.ts`、`crawl/crawler-migration.ts` | 生产 |
| URL Frontier | `apify_site_url` 持久化队列，状态机 queued/processing/fetched/failed/skipped，`(site_id, url_normalized)` 唯一，sha256 变化检测、到期重抓、断点续采 | `crawl/frontier.service.ts`（504 行） | 生产 |
| 快照存储 | gzip 落盘 `data/snapshots/<id>/<yyyy>/<mm>/<sha[0:2]>/<sha>.html.gz`、sha256 全局去重、charset 固化、版本号、原子写、manifest | `snapshot/snapshot.service.ts`（676 行） | 生产 |
| 采集引擎 | HttpCrawler 子进程（模板生成 `crawlee-main.js`）、per-host 限速/并发/退避/robots、私网防护（allowPrivateIp） | `crawl/crawl.service.ts`（1204 行） | 生产 |
| 浏览器渲染 | `browserConfig.urlPatterns` 正则命中 URL 走 Playwright，渲染等待策略（title + a[href]≥10 轮询），失败降级静态，`rendered:true` manifest 标注 | `crawl/browser-executable.ts`、`crawl.service.ts` | 生产（czggzy 验证） |
| 离线解析引擎 | XPath/CSS 双引擎、三类规则（list/fields/spa-fallback）、spaFields 语义、字段类型 string/number/boolean/date/auto | `parse/parsing-core.ts`（734 行）、`parse/parse-rules.ts` | 生产 |
| 多解析任务 | `parse_tasks` 权威配置（逐任务 CRUD API）、`apify_parse_state` 惰性 pending、任务级 urlPattern/categoryPatterns 过滤、每任务独立 dataset（`results-<id>-<taskId>`）、`parse_status` 列镜像兼容 | `crawler/crawler.service.ts`、`parse/parse.service.ts`（440 行） | 生产 |
| 分类标注 | `categoryRules` URL 栏目码（6/9/12 位前缀链）推导，三层落点，存量回填幂等 | `crawl/category.ts`（78 行） | 生产（UI 已下架，逻辑保留） |
| 运行编排 | run 模式 full/incremental/crawl/parse（tasks 收窄、full 重放）、run 生命周期/日志 SSE/统计回写全复用 | `run/`、`v2/crawlers.v2.controller.ts` | 生产 |
| 调度 | schedule `{type:'run_crawler'}` 复用现有 cron | `schedule/` | 生产 |
| 前端 | 9 个页面：列表/新建/配置/快照/解析任务/运行记录/存储/详情，快照深链（?parseStatus=&taskId=）、解析状态四态列、dataset 产出列 | `apify-fed/src/pages/crawlers/*` | 生产 |
| API | 认证/错误/分页与 v2 全站一致；`/v2/sites/*` 保留 deprecated 别名 | `v2/crawlers.v2.controller.ts` | 生产 |

### 2.2 平台化缺口（本文档的工程范围）

| # | 缺口 | 现状 | 影响 |
|---|---|---|---|
| G1 | 站点模板/行业预设 | 每个新站点从零配置（起始 URL + 抓取策略 + 解析任务 + 分类规则） | 新站点接入靠人肉调试，不可复制 |
| G2 | 规则命中率自检 | 规则质量靠人工抽验，无量化诊断 | 规则缺漏（未覆盖页面形态）难以发现 |
| G3 | 多站点运营视图 | 爬虫列表为纯 CRUD 表格 | 3+ 站点后无法一屏看健康度 |
| G4 | 附件下载 | fields 规则仅文本抽取，招标文件/PDF 等附件无落盘能力 | 垂直站点核心数据（附件）缺失 |
| G5 | 快照生命周期清理 | `snapshot_policy` 已配置未实现清理任务 | 磁盘长期膨胀 |
| G6 | robots/sitemap 种子 | `respectRobots`/`sitemapUrl` 已配置未实现 | 遍历范围依赖链接闭合，易漏页 |
| G7 | 分类树 UI 下架后无栏目维度可视 | category 逻辑保留但前端无入口 | 栏目覆盖度不可见（yz 004006 类目遗漏教训） |

---

## 3. 平台架构总览

### 3.1 分层视图

```
┌─ 接入层 ── 站点模板（行业预设）│ 规则命中率自检 │ 多站点运营视图        ← L2 新增
├─ 编排层 ── Run 模式（crawl/parse/full/incremental）│ Schedule cron │ Webhook
├─ 引擎层 ── 采集：HttpCrawler 子进程 + Playwright 渲染 + Frontier 调度
│            解析：parsing-core（XPath/CSS 双引擎）                        ← 已建成，不动
├─ 资产层 ── 快照仓库（gzip+索引）│ Frontier 状态 │ 解析状态 │ dataset │ 附件仓库 ← L2 新增
└─ 数据层 ── apify_crawler / apify_site_url / apify_snapshot / apify_parse_state
              / apify_run / apify_dataset / apify_parse_state
```

### 3.2 核心设计原则

**继承（已落地，保持不动）**：

1. **抓取与解析解耦**：爬虫模块零数据提取，解析模块零网络请求，耦合点仅为快照文件 + 索引。
2. **爬虫独立实体**：`apify_crawler` 独立于 actor，run 复用 `apify_run`（crawler_id 关联）。
3. **配置即引擎**：SiteConfig + parseTasks + categoryRules 全 JSON 配置驱动，无内容嗅探。
4. **多解析任务**：同一批快照可被多套规则各自抽取、各自落库；解析只按任务手动触发。
5. **官方 SDK 直跑**：crawlee 子进程注入官方环境变量直连宿主 `/v2`，SDK 零修改。

**新增（平台化原则）**：

6. **配置即模板**：站点模板 = 完整配置快照（SiteConfig + parseTasks + categoryRules）的可序列化资产；模板应用 = 实例化 + 覆写。
7. **规则质量可度量**：每个解析 run 输出命中率诊断（list 提取率 / fields 填充率 / 空值率 / 未覆盖 URL 清单），以证据驱动规则迭代。
8. **解析保持纯离线**：附件下载不得引入解析期网络请求——附件 URL 在解析期提取并回注 Frontier，下载归采集阶段执行（见 §5.4）。
9. **存量零迁移**：所有平台化改动只新增表/列，现有 3 个站点数据零改动；模板应用只写 `template_id` 新列。

---

## 4. 核心数据模型

### 4.1 现有（4 张爬虫表 + 复用）

```text
apify_crawler     爬虫实体：站点/抓取策略/快照策略/解析任务(parse_tasks JSON)/分类规则/浏览器渲染/proxy
apify_site_url    URL Frontier：状态机 + category + last_sha256 + next_fetch_at（跨 run 持久）
apify_snapshot    快照索引：sha256 唯一 + charset + stored_path + parse_status（镜像 default 任务）
apify_parse_state 快照 × 任务状态：惰性 pending + dataset_item_id（task 'default' 与 snapshot 镜像）
```

dataset 命名：`results-<crawlerId>`（default）/ `results-<crawlerId>-<taskId>`（其余任务）；run.dataset_id = 展示 dataset。

### 4.2 平台化新增

```text
apify_site_template  站点模板表（L2）
  id | name | vertical(行业标签) | description | icon?
  | config_json   (SiteConfig 完整快照，startUrls 允许占位符 {{domain}})
  | parse_tasks_json (规则集快照)
  | category_rules_json (分类模板，可空)
  | source_crawler_id (沉淀来源，可空) | use_count | created_by | created_at | updated_at

apify_crawler 新增列（运行时 ALTER，存量库零迁移）
  template_id   （应用模板来源，纯记录不联动）
  vertical      （行业标签，运营分组维度）
  tags          （JSON 数组，自定义标签）

apify_crawler_attachment（L2 · 附件资产，可选独立表）
  id | crawler_id | url | url_normalized(唯一) | status(queued/downloaded/failed)
  | file_path | file_size | mime_type | sha256 | dataset_id | dataset_item_id
  | downloaded_at | error | created_at

frontier 增列：is_attachment（附件 URL 复用 apify_site_url 队列，L2 若采用 §5.4 方案 A）
```

---

## 5. 通用化设计（垂直行业维度）

### 5.1 站点模板（G1）

**模板 = 可实例化的完整站点配置**。从已验证站点沉淀，反向驱动新站点接入。

| 设计项 | 方案 |
|---|---|
| 模板内容 | SiteConfig（startUrls 用 `{{domain}}` 占位）+ parseTasks 规则集 + categoryRules + 推荐抓取策略（限速/并发/刷新周期） |
| 行业预设（v1） | ① 公共资源交易（招标/中标/变更，从 yz/czggzy 沉淀）② 政务公开（通知公告/政策文件/政府门户，从 wuhan 沉淀）③ 通用列表站（栏目列表 + 详情页兜底形态） |
| 接入流程 | 新建爬虫 → 选模板 → 填 domain（生成 startUrls）→ 规则预览 → 试采集 → 命中率自检报告 → 调规则 → 上线。**目标：10 分钟** |
| 模板更新 | 模板版本化（`version` 列）；已应用站点不自动跟随，管理界面提示「模板有更新，差异对比后可应用」 |
| 沉淀流程 | 站点规则打磨成熟后 → 一键「沉淀为模板」（source_crawler_id 溯源），经人工确认入库，避免低质量模板泛滥 |

### 5.2 规则命中率自检（G2）

解析 run 的产物从「dataset 条目」扩展到「诊断报告」，规则质量可量化：

| 指标 | 定义 | 用途 |
|---|---|---|
| list 提取率 | list 规则命中页面中，itemLinkSelector 实际提取到链接的占比 | 漏提取 → 采集覆盖缺口 |
| fields 填充率 | 详情页字段非空率（按字段粒度） | 单字段空值 → 选择器过时 |
| 空值率 / 默认值占比 | 命中 defaultValue 的条目占比 | 字段结构变化信号 |
| 未覆盖 URL 清单 | 无规则命中（或仅兜底命中）的快照列表 + 页面形态指纹（URL 前缀分组） | 规则缺口证据 |
| 规则时效性 | 命中率与上次 run 的差值 | 站点改版预警 |

落地方式：`parse.service.ts` run 结束时聚合统计写 run 日志 + `GET /v2/crawlers/:id/diagnostics?runId=` 返回报告；前端解析任务页展示。**诊断只看证据**（URL 清单 + 样本预览），不做自动结论。

### 5.3 分类体系模板化（G7）

- category.ts 逻辑（URL 栏目码前缀链推导）保留不动；分类规则随模板分发（模板内容含 categoryRules）。
- 恢复前端分类树入口：快照页「未分类率」监控（`__none__` 占比），栏木覆盖度按分类统计——直接回应 yz 004006 简易交易类目遗漏教训。
- 行业分类模板 v1：公共资源交易四大类（工程建设/政府采购/土地/产权）、政务公开栏目树（机构/政策/公告/解读）。

### 5.4 附件下载（G4 · 垂直站点刚需）

政务/交易站点的核心数据往往包含附件（招标文件、PDF、附件表）。**约束：解析保持纯离线**，因此附件走「解析期提取 URL → 采集期下载」两段式：

```
fields 规则新增字段类型 attachment（selector 取 a[href] / href + 文件名）
  → 解析期：提取附件 URL + 文件名 → 回注 Frontier（或 attachment 表，status=queued）
  → 采集期：附件 URL 入队下载（复用限速/重试/代理管线，不渲染）
  → 落盘：data/attachments/<crawlerId>/<sha256>.<ext>，索引行记 file_path/size/mime
  → dataset item 补字段：attachment: { name, url, path, size }（幂等 hash 含 URL）
```

方案选择：
- **方案 A（推荐）**：附件 URL 复用 `apify_site_url`（加 `is_attachment` 列），一套队列、一套限速、天然断点续采。缺点：附件 URL 进入站内链接遍历（需在 enqueue 时标记并从链接提取中排除）。
- 方案 B：独立 `apify_crawler_attachment` 表，采集 run 末尾批量补抓。解耦干净，但多一套队列逻辑。
- v1 不做：附件变更 Diff、附件版本保留策略。

### 5.5 多站点运营视图（G3）

爬虫列表从纯 CRUD 表格升级为运营视图（保留现有表格能力，默认切换视图）：

| 维度 | 内容 |
|---|---|
| 分组 | 按 vertical / tags 分组统计（站点数、今日 run 数） |
| 健康度 | 采集成功率 + 解析成功率 + 增量空转率 + 最近 run 状态加权；健康/警告/异常三档 |
| 资产规模 | 快照数、dataset 条目数、磁盘占用（snapshot + attachment）、最近采集时间 |
| 全平台统计 | 总快照数、总条目数、磁盘总量、失败 TOP 站点、未解析积压 |

数据来源：现有 `getSiteStats` 单条 SQL 扩展（快照/解析状态计数已有），磁盘占用加 `snapshot.service` 汇总。

---

## 6. 演进路线与里程碑

### 6.1 能力分层

| 层 | 内容 | 状态 |
|---|---|---|
| **L1 单站点全链路** | 采集/快照/解析/调度/前端/浏览器渲染 | 已建成（生产） |
| **L2 平台化** | 站点模板、规则自检、运营视图、分类树恢复、附件下载、快照清理、robots/sitemap | 本文档工程范围 |
| **L3 规模化** | 对象存储适配、Webhook 数据变更事件、代理池管理、导出增强、分布式采集 | 可选 |

### 6.2 里程碑

| 里程碑 | 内容 | 预估 | 验收标准 |
|---|---|---|---|
| **M1 模板化接入** | `apify_site_template` 建表 + 模板 CRUD + 应用 API；从 wuhan/yz/czggzy 沉淀 2-3 个行业模板；前端新建向导（选模板 → 填 domain） | 1 周 | 新站点仅填 domain 生成完整配置，采集→解析跑通；存量 3 站点零改动 |
| **M2 规则自检** | 解析 run 诊断统计（5.2 全部指标）+ `GET /v2/crawlers/:id/diagnostics` + 前端报告展示 | 3 天 | 对已落地站点跑出诊断报告，能指出规则缺口（含未覆盖 URL 清单） |
| **M3 运营视图** | 爬虫列表运营视图（分组/健康度/资产规模）+ 全平台统计；`GET /v2/crawlers/stats` | 3 天 | 3 站点一屏看全，故障站点一眼定位 |
| **M4 生命周期闭环** | 快照保留策略清理任务（keepVersionsPerUrl/maxAgeDays 落地）；robots.txt + sitemap 种子；分类树 UI 恢复 + 未分类率监控 | 1 周 | 超期快照自动清理；robots 拒绝页面正确 skipped；分类覆盖可见 |
| **M5 附件下载** | fields 规则 attachment 类型 + 附件队列（方案 A）+ 下载管线 + 前端字段编辑器支持 | 1 周 | 招标站点附件全量落盘，dataset 可溯源附件路径；解析仍零网络 |
| **M6 规模化（可选）** | 对象存储（stored_path 改 URI）、Webhook 数据变更、代理池管理 | 视需 | 存储可横向替换；数据变更可订阅通知 |

**依赖关系**：M1 → M2 → M3 顺序推进（模板质量依赖自检反馈）；M4/M5 与 M1-M3 无依赖可并行；M6 独立。

### 6.3 验收红线（贯穿所有里程碑）

1. 现有 3 个已验证站点（wuhan / yz / czggzy）回归采集 + 解析一次，数据零迁移。
2. 数据库只新增表/列，不修改现有表结构与语义。
3. 解析模块始终保持零网络请求（日志可验证）。
4. 引擎层（crawl/parse/snapshot/frontier 核心链路）零重构，只做增量扩展。

---

## 7. 风险与决策点

| # | 风险/决策 | 说明 | 建议 |
|---|---|---|---|
| R1 | 模板泛化度 | 行业模板过泛则失去 10 分钟接入价值；过窄则维护成本高 | 沉淀走「真实站点验证 → 人工确认入库」流程，禁止未经验证的模板 |
| R2 | 命中率自检误报 | 低命中率不一定是规则错（站点结构特殊） | 报告给证据（URL 清单 + 样本预览），不自动判定 |
| R3 | 附件下载体积/风险 | 附件可能大文件、外链、敏感内容 | 限 size + 限域 + allowPrivateIp 同款防护；下载失败可重试，不影响采集主流程 |
| R4 | 分类体系过时 | 站点栏目调整 → 分类率下降（yz 004006 教训） | 未分类率监控 + 分类模板版本化 + 定期重放分类（category 由 URL 推导，重放零成本） |
| R5 | 快照磁盘膨胀 | 快照资产化 + 附件双重增长 | M4 清理任务先行；磁盘告警（现有 <10% 告警保留）；对象存储为终极出口（M6） |
| R6 | 规则资产复制漂移 | 跨站点复制规则集后各自演化 | v1 拷贝语义（模板实例化即拷贝），不做引用绑定，避免意外联动 |
| R7 | 附件方案选型 | 方案 A（复用 frontier）vs 方案 B（独立表） | 推荐 A（一套队列/限速/断点），M5 开始时确认 |

**开放问题（需产品确认）**：

1. 站点模板是否需要「模板市场」形态（公共模板 vs 私有模板），还是 v1 仅私有？
2. 附件下载是否需要独立开关（合规场景可能仅需元数据不下载附件）？
3. 运营视图健康度的三档阈值（成功率/空转率权重）需与使用习惯对齐，v1 给默认值可调。

---

## 8. 附录

### 8.1 新增表结构草案

```text
apify_site_template
  id text PK | name text | vertical text | description text
  | config_json text        -- SiteConfig 完整快照（startUrls 含 {{domain}} 占位）
  | parse_tasks_json text   -- parseTasks 快照
  | category_rules_json text -- 可空
  | source_crawler_id text  -- 沉淀来源（可空）
  | use_count integer default 0
  | created_by text | created_at text | updated_at text

apify_crawler 新增列（ALTER_MIGRATIONS）
  template_id text | vertical text | tags text default '[]'

apify_crawler_attachment（方案 B 时使用；方案 A 走 frontier 加 is_attachment）
  id text PK | crawler_id text | url text | url_normalized text UNIQUE
  | status text default 'queued' | file_path text | file_size integer | mime_type text
  | sha256 text | dataset_id text | dataset_item_id text
  | downloaded_at text | error text | created_at text
```

### 8.2 与 PRD v0.4 演进对照

| PRD v0.4 规划 | 现状 | 本文档 |
|---|---|---|
| site 模式挂在 Actor（httpTemplate.mode='site'） | 独立 `apify_crawler` 实体，`/v2/crawlers/*`，sites 为 deprecated 别名 | 继承 |
| 单套 parseRules | 多解析任务 parseTasks（每任务独立 dataset） | 继承 |
| 快照保留策略（每 URL 3 版/180 天） | 配置已承载，清理任务未实现 | **M4 落地** |
| robots.txt / sitemap 种子（P2 规划） | 配置已承载，未实现 | **M4 落地** |
| 分类标注 | 已实现（category.ts），UI 下架 | **恢复 UI + 模板化** |
| 浏览器渲染（P2 预留） | 已实现（Playwright + 降级） | 继承 |
| 对象存储 / WARC / Diff（P3） | 未实现 | **M6 可选**（WARC/Diff 不排期） |
| —（PRD 无平台化规划） | — | **模板 / 自检 / 运营视图 / 附件（本文档新增）** |
