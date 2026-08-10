# 行业 → 招投标 垂直领域管理页面

## Context

后端招投标垂直 API 已全部就绪（`/v2/gov/tenders/items` 多维筛选、`projects/:no` 项目时间线、`items/:itemId/project` 手动补关联、`export.xlsx` 台账导出，见 `apify-service/src/v2/tenders.v2.controller.ts`），`apify_tender_item` 索引表也已建好，但前端完全没有入口页面，且现有 6 个招投标爬虫（永州/郴州/张家界/衡阳/长沙公共资源交易中心、湖南政府采购监管平台）`template_id=''`，parse 侧不会写入台账索引（触发条件：`httpTemplate.templateId === 'tender'`，parse.service.ts:135）。

本任务：新增侧栏「行业」菜单 →「招投标」子菜单，落地一个 **台账 + 垂直爬虫管理结合** 的页面；并回填 6 个爬虫 `template_id='tender'`（含 region），使其下次运行自动进台账（回填后 gov 站点总览的 scenario 列也会自动显示「招投标全量」，因为 overview 直接读 `crawler.template_id`）。

## 改动清单

### 后端（1 新增 + 1 修改）

**新增 `apify-service/src/crawl/tender-backfill.ts`** — 幂等启动迁移（沿用 `crawler-migration.ts` 先例）：
- 导出 `backfillTenderTemplate(db)`：按名称匹配 6 个爬虫，`UPDATE apify_crawler SET template_id='tender', region='永州市|郴州市|张家界市|衡阳市|长沙市|湖南省'`，WHERE 守卫 `template_id='' AND region=''`（幂等，不覆盖用户后续修改）
- 名称匹配用 `IN (...)` 精确匹配（长沙那行 name 就是「长沙」，不要用 LIKE 模糊）
- 文件头注释附等价 sqlite3 SQL（供快速手动执行）

**修改 `apify-service/src/database/database.service.ts`** — 初始化末尾调用 `backfillTenderTemplate`（与 crawler-migration 同处挂载）。

### 前端（1 新增 + 3 修改）

1. **新增 `apify-fed/src/pages/industry/tender.tsx`**（懒加载路由页，目录名与导航组同名）
2. **`apify-fed/src/utils/resource.ts`** — gov 段落后追加：
   - `tenderItems: '/v2/gov/tenders/items'`
   - `tenderProject: (no) => '/v2/gov/tenders/projects/' + encodeURIComponent(no)`
   - `tenderUpdateProject: (itemId) => '/v2/gov/tenders/items/' + itemId + '/project'`
   - `tenderExport: '/v2/gov/tenders/export.xlsx'`
3. **`apify-fed/src/layouts/apify-layout.tsx`** — 「政务平台」组后新增：
   `{ title: '行业', items: [{ type: 'item', to: '/apify/industry/tender', label: '招投标', icon: <StrokeIcon d={ICONS.xxx} /> }] }`（icon 从现有 ICONS 挑一个合适的，如 filter 或 document）
4. **`apify-fed/src/routes/index.tsx`** — `const TenderLedgerPage = lazy(() => import('@/pages/industry/tender'))` + children 追加 `{ path: 'industry/tender', Component: TenderLedgerPage }`

## 页面结构（tender.tsx 单文件）

- **数据源**（全部现有 API，零后端新增）：
  - 垂直爬虫：`GET /v2/crawlers` → 前端过滤 `templateId === 'tender'`（仅 6 条，无需服务端过滤参数）
  - 台账：`GET /v2/gov/tenders/items`（offset/limit 服务端分页，`apiFetchList` 或手动解 `{items,total}`）
- **统计卡 4 张**（StatCard）：公告总数（无筛选 limit=1 取 total）、近 30 天新增（dateFrom=today-30 的 total）、招投标爬虫数、当前筛选命中数（动态 total）；空数据展示 0 + 副标题
- **垂直爬虫表**：站点名、地区（region）、场景 Tag「招投标全量」、最近运行（lastRunAt + StatusChip）、操作「详情」→ `/apify/crawlers/:id/config`
- **台账筛选区**：antd Form inline（参考 actors/runs.tsx 筛选区）：region Select（常量 `['永州市','郴州市','张家界市','衡阳市','长沙市','湖南省']`，不依赖数据 distinct）、tenderType Select（枚举来自 `gov-template/scenarios.ts` tender 的 8 类公告类型）、日期 RangePicker、InputNumber 金额区间（min/max budget）、crawlerId Select（来自爬虫表）、keyword Input；「查询/重置」
- **台账列**：标题（ellipsis，链接 `data.sourceUrl`）、项目编号（tenderNo，可点开时间线）、地区、类型 Tag、发布单位、发布时间、预算/中标金额（千分位）、附件数、操作「补关联」
- **分页**：服务端 offset/limit，Table pagination 用 total；**筛选变更必须重置 offset=0**
- **项目时间线**：Modal（轻交互），纯 CSS 纵向时间线（border-l + 圆点），每条展示 tenderType Tag + 日期 + 标题 + data 内 projectName/agency/winSupplier/金额，grid 布局；**禁用 antd Descriptions（tsc 崩溃坑）**
- **补关联**：行操作 → 小 Modal 输入 projectNo → `PUT /v2/gov/tenders/items/:itemId/project` → 成功后刷新列表
- **导出**：按钮带当前筛选 → `window.open(api.tenderExport + buildQuery({...filters, token: getToken()}), '_blank')`（沿用 dataset-detail.tsx:188 token 直链先例，不用 fetch blob）

## 实施顺序

1. 后端回填迁移（先跑通，之后爬虫运行才进台账）
2. resource.ts 常量 → 导航 + 路由 → 页面骨架（统计卡 + 爬虫表）→ 台账表 + 筛选 + 分页 → 时间线 + 补关联 → 导出

## 验证

1. 后端启动日志确认迁移执行；`sqlite3 data/app.db "SELECT id,name,template_id,region FROM apify_crawler"` 6 行均为 tender + 对应地区
2. 前端 `npm run dev`，侧栏出现「行业 → 招投标」，进入 `/apify/industry/tender` 无报错，爬虫表显示 6 站、台账空态正常
3. 筛选/分页/重置交互；点项目编号（有数据后）开时间线；导出按钮下载 xlsx
4. 触发一次爬虫运行（`POST /v2/crawlers/:id/runs`）验证 `apify_tender_item` 落库，台账出现数据
5. `/apify/gov/sites` 总览确认 6 站场景列显示「招投标全量」
