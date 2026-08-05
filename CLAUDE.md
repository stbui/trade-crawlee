# Trade Crawlee — Apify 控制台完整实现

## 项目概述

自托管 Apify Console 替代方案，提供 Actor（执行器）管理、采集任务调度、数据存储、Webhook 通知等完整能力。前端基于 React + Ant Design + Tailwind + Refine，后端基于 NestJS + Drizzle ORM + SQLite/Turso。

## 规则

- **禁止加载 `node_modules` 目录** — 读取或搜索任何文件时跳过 `node_modules`，使用项目的 `ignorePatterns` 配置。
- **AI 代理协作规范** — 缓存策略、架构规则、编码规范详见根目录 `AGENTS.md`。

## 项目结构

```
trade-crawlee/
├── AGENTS.md                 # AI 代理工作指南（缓存策略/架构规则/编码规范）
├── start.sh                  # 一键启动脚本（前后端同时启动）
│
├── apify-fed/               # 前端 — React SPA
│   └── src/
│       ├── App.tsx                    # 根组件（AuthProvider + ThemeProvider + ConfigProvider + 路由）
│       ├── main.tsx                   # 入口
│       ├── globals.css                # 全局样式（Tailwind + 暗色变量）
│       ├── env.d.ts                   # 环境类型声明
│       ├── auth/                      # JWT 认证（/api/auth/*）
│       │   └── client.tsx             # AuthProvider + useAuth hook
│       ├── components/                # 共享 UI 组件
│       │   ├── PageHeader/            # 页面标题 + 操作按钮容器
│       │   ├── Page/                  # 页面骨架容器（含 Tab 页签）
│       │   ├── StatCard/              # 统计卡片
│       │   ├── CardSection/           # 卡片区块
│       │   ├── ContentContainer/      # 内容容器
│       │   ├── EmptyState/            # 空状态
│       │   ├── Skeleton/              # 骨架屏（表格/卡片/统计/详情/列表）
│       │   ├── StatusBadge/           # 状态图标徽章（running/success/failed/pending）
│       │   ├── StatusChip/            # 状态标签
│       │   ├── BulkActionBar/         # 批量操作栏
│       │   ├── RowActions/            # 行操作菜单
│       │   ├── SideNav/               # 侧栏导航（Item/SubItem/ExpandItem/NavSection）
│       │   ├── AiChatPanel/           # AI 聊天面板
│       │   ├── page-loader/           # 加载指示器
│       │   ├── lib/                   # 工具库（cn.ts 类名合并 / styles.ts 样式）
│       │   ├── icons.tsx              # SVG 图标集
│       │   ├── theme.ts               # 设计系统 Token（亮/暗双套颜色、常量）
│       │   ├── theme-provider.tsx     # ThemeProvider + useAppTheme/useAppThemeColors
│       │   └── index.ts               # 组件统一 barrel 导出
│       ├── layouts/                   # 布局组件
│       │   └── apify-layout.tsx       # Apify 控制台主布局（侧栏 + 主体）
│       ├── pages/                     # 页面组件
│       │   ├── actor-detail/          # Actor 详情（路由容器）
│       │   ├── actor-dev/             # 开发模式执行器
│       │   ├── actor-list/            # Actors 列表
│       │   ├── actors/                # Actor 详情子页
│       │   │   ├── source/            #   源码（Editor/Toolbar）
│       │   │   ├── run.tsx            #   手动运行
│       │   │   ├── run-inline.tsx     #   内联运行
│       │   │   ├── settings.tsx       #   设置
│       │   │   ├── endpoints.tsx      #   端点
│       │   │   ├── input/             #   输入
│       │   │   ├── information/       #   信息（readme/stats）
│       │   │   ├── runs.tsx           #   运行记录
│       │   │   ├── builds.tsx         #   构建
│       │   │   ├── versions.tsx       #   版本
│       │   │   ├── integrations.tsx   #   集成
│       │   │   ├── monitoring.tsx     #   监控
│       │   │   ├── statistics.tsx     #   统计
│       │   │   ├── saved-tasks.tsx    #   保存的任务
│       │   │   ├── issues.tsx         #   问题
│       │   │   └── reviews.tsx        #   评价
│       │   ├── auth/                  # 登录/注册
│       │   ├── billing/               # 计费
│       │   ├── dashboard/             # 仪表盘
│       │   ├── development/           # 开发中心
│       │   ├── insights/              # 洞察（含 monetization 子页）
│       │   ├── integrations/          # 集成列表
│       │   ├── messaging/             # 消息
│       │   ├── proxy/                 # 代理（含 groups/http-settings 子页）
│       │   ├── run-detail/            # 运行详情（log/output/storage/input/tabs）
│       │   ├── runs/                  # 全局运行列表
│       │   ├── schedules/             # 定时任务（含 detail/new/edit）
│       │   ├── settings/              # 设置
│       │   ├── storage/               # 存储（Dataset/KV Store/Request Queue）
│       │   ├── store/                 # Apify Store
│       │   ├── task-detail/           # 任务详情
│       │   └── tasks/                 # 任务列表
│       ├── providers/                 # Refine Provider 适配层
│       │   ├── index.tsx              # RefineProvider 入口
│       │   ├── data-provider.ts       # CRUD 适配器
│       │   ├── auth-provider.ts       # 认证适配器
│       │   ├── router-provider.ts     # 路由适配器
│       │   ├── notification-provider.ts # 通知适配器
│       │   ├── message-bridge.tsx     # antd message 桥接
│       │   └── resources.ts           # Refine 资源定义
│       ├── routes/                    # 路由配置
│       │   └── index.tsx              # 完整路由树（React Router v7）
│       └── types/                     # TypeScript 类型定义
│           └── index.ts               # Actor/Run/Dataset/Schedule/Webhook 等
│
├── apify-service/           # 后端 — NestJS
│   ├── src/
│   │   ├── v2/                       # Apify 官方 API v2 兼容层（acts/datasets/kv/rq/actor-runs/tasks/schedules/webhooks/users/console 扩展）
│   │   ├── main.ts                   # 启动入口
│   │   ├── app.module.ts             # 根模块
│   │   ├── app.setup.ts              # 全局配置（CORS/管道/拦截器/过滤器）
│   │   ├── apify.controller.ts       # Apify 统一路由
│   │   ├── app.service.ts            # 根服务
│   │   ├── auth/                     # 认证模块（login/register/logout/me）
│   │   ├── database/
│   │   │   ├── schema.ts             # Drizzle ORM 表定义（18 张表）
│   │   │   ├── database.module.ts     # 数据库模块
│   │   │   └── database.service.ts    # 数据库服务（SQLite/Turso）
│   │   ├── actor/                    # Actor 领域（CRUD/版本/构建/issues/reviews）
│   │   ├── run/                      # 运行管理（执行/日志/控制）
│   │   │   ├── dto/                  #   请求 DTO
│   │   │   └── entities/             #   实体
│   │   ├── scraper/                  # 采集引擎（HTTP/HTML/Browser/List-Detail）
│   │   ├── settings/                # 用户设置
│   │   ├── ai/                       # AI 代码生成（DeepSeek API）
│   │   ├── datasets/                 # 数据集（CRUD/导出/追加）
│   │   │   └── dto/                  #   请求 DTO
│   │   ├── kv-stores/                # KV 存储
│   │   │   └── dto/                  #   请求 DTO
│   │   ├── request-queues/           # 请求队列
│   │   │   └── dto/                  #   请求 DTO
│   │   ├── schedule/                 # Cron 调度
│   │   │   ├── dto/                  #   请求 DTO
│   │   │   └── entities/             #   实体
│   │   ├── task/                     # 保存的任务
│   │   │   ├── dto/                  #   请求 DTO
│   │   │   └── entities/             #   实体
│   │   ├── webhook/                  # Webhook 管理
│   │   │   ├── dto/                  #   请求 DTO
│   │   │   └── entities/             #   实体
│   │   ├── notifications/            # 通知系统
│   │   ├── bookmarks/                # 书签
│   │   ├── api-tokens/               # API 令牌
│   │   ├── billing/                  # 计费模块
│   │   ├── workspace/                # 文件工作区（源码文件系统管理）
│   │   ├── stats/                    # 统计
│   │   └── common/                   # 共享（guards/filters/interceptors/utils）
│   │       ├── guards/               #   JWT/权限守卫
│   │       ├── filters/              #   异常过滤器
│   │       ├── interceptors/         #   响应拦截器
│   │       └── decorators/           #   自定义装饰器
│   ├── seed/actors/                  # 预置 Actor 种子数据
│   └── data/                         # 运行时数据（数据库/actor 工作区）
```

## 技术栈

### 前端
- **React 19.2** + TypeScript + Vite 6
- **Ant Design 6** + `@ant-design/icons` + `@ant-design/charts`
- **Tailwind CSS 4** (`@tailwindcss/vite`) — 原子样式，暗色模式通过 `<html class="dark">` 变量覆盖
- **Refine** (`@refinedev/core`) — 数据层框架
- **React Router 7** — 路由（`createBrowserRouter` + `RouterProvider`）
- **TanStack React Query 5** — 数据查询（Refine 内置）
- **dayjs** — 日期处理
- **prismjs** + **react-simple-code-editor** — 代码编辑器
- **react-js-cron** — Cron 表达式编辑器

### 后端
- **NestJS 11** + TypeScript（`nodenext` module resolution）
- **Drizzle ORM** (`drizzle-orm` + `drizzle-kit`) — ORM
- **SQLite** (libSQL/Turso) — 数据库
- **class-validator/class-transformer** — DTO 校验
- **jsonwebtoken** + **bcryptjs** — JWT 认证
- **apify**（^3.7.2）+ **crawlee**（^3.17.0）— actor 运行时官方 SDK（package-gen KNOWN_PACKAGES 自动安装）
- **cookie-parser** — Cookie 解析
- **dotenv** — 环境变量

## API 规范

### Apify 官方 API v2（唯一 API）
- 基础路径: `/v2`（对齐 Apify 官方 API v2，官方 apify SDK / apify-client 零修改可用）
- 响应格式: 成功 `{ data: T }`；错误 `{ error: { message, type, data } }`（2xx 以外）
- 认证: `Authorization: Bearer <JWT>`（登录签发 7 天 JWT，存 localStorage）；直链下载用 `?token=` query
- 分页: `offset/limit` + `x-apify-pagination-*` 响应头（dataset items）
- 端点: acts / actor-runs / actor-tasks / datasets / key-value-stores / request-queues / schedules / webhooks / users / store 及自托管扩展（source-files / ai/generate / log/stream SSE / stats / billing 等）

### 认证端点（v2 风格）
- `POST /v2/users/login`（{username, password} → {token, user}）、`POST /v2/users/register`、`GET/PUT /v2/users/me`

### 代理配置
- 前端 Vite 开发服务器代理 `^/v2/` → `http://localhost:3002`

## 启动命令

```bash
# 一键启动（前后端同时启动）
./start.sh

# 前端（单独）
cd apify-fed && npm run dev

# 后端（单独）
cd apify-service && npm run start:dev

# 数据库迁移
cd apify-service && npm run db:push

# 数据库 Studio（Drizzle Kit）
cd apify-service && npm run db:studio
```

## 关键架构决策

1. **源码文件系统化**: Actor 源码存储在 `data/actors/<id>/` 文件系统，数据库只存元数据（`workspace.service.ts`）
2. **配置驱动采集（配置即引擎，显式声明）**: 执行器分两类——**Actor**（sourceType ∈ `script|crawlee|http|html|browser|list-detail`，`sourceType=crawlee` 且 `httpTemplate.mode∈{http,html}` 走官方 SDK 配置驱动，其余走 ScraperService 进程内引擎；`httpTemplate.mode='site'` 已废弃拒绝）与 **爬虫 Crawler**（整站采集独立实体 `apify_crawler`，不再寄生 actor）。引擎分流无内容嗅探（曾用 hasXPathSelectors，已删除）
3. **爬虫独立实体**: 整站采集（frontier 队列 + 快照 + 离线解析）独立成 `apify_crawler`，CRUD 走 `/v2/crawlers/*`，run 复用 `apify_run`（`crawler_id` 关联，`actor_id` 置空）；解析产物写 crawler 固定 dataset `results-<crawlerId>`，run 的 `dataset_id` 直接挂它（run 详情页 dataset 正确）；`/v2/sites/*` 保留为 deprecated 别名；存量 site actor 由启动迁移自动转为 crawler（id 沿用，快照文件/URL 队列零迁移）
3. **Refine 适配**: 通过 `providers/data-provider.ts` 将 REST API 适配为 Refine DataProvider，通过 `providers/RefineProvider` 注入 Context，但保留 React Router v7 手写路由
4. **设计系统 Token**: `components/theme.ts` 定义亮/暗双套颜色与常量（`getTheme(isDark)` 读取），全站复用
5. **XPath/CSS 双引擎**: `scraper.service.ts` 内置轻量级 XPath 解析器 + 正则 CSS 选择器，无需依赖 puppeteer/cheerio
6. **React Router v7 路由**: `routes/index.tsx` 定义完整路由树，App.tsx 中 `createBrowserRouter` 组装，所有页面组件使用 `React.lazy` 懒加载
7. **独立 Auth 模块**: 认证在独立的 `auth/` 模块，通过 `/api/auth/*` 路径与业务 API 分离，前端通过 `auth/client.tsx` 的 `AuthProvider` 统一管理状态
8. **亮/暗主题双轨联动**: `ThemeProvider`（`components/theme-provider.tsx`）切换 `<html class="dark">`（Tailwind 变量侧）+ antd `ConfigProvider` algorithm（antd 侧），localStorage 持久化
9. **Tailwind + antd 混用**: `globals.css` 引入 Tailwind，antd 组件级 token 在 App.tsx 的 `getComponentTokens` 中按亮/暗定义
10. **官方 SDK 直跑**: actor 子进程安装官方 `apify`（3.7.x）+ `crawlee`（3.17.x）npm 包，注入官方环境变量（`APIFY_IS_AT_HOME=1` / `APIFY_TOKEN` / `APIFY_API_BASE_URL` / `ACTOR_DEFAULT_*`）以平台模式直连宿主 `/v2`——**官方 SDK 零修改**；输入/输出走默认 KV 的 `INPUT`/`OUTPUT` key；actor 级增量状态存 `kv_actor_<actorId>` store（`state:<name>` key，写时 `:` 转义为 `_` 以通过 SDK key 校验，旧数据零迁移）；日志解析官方 `@apify/log` 输出格式（ANSI 剥离 + LEVEL 识别）

## 数据库表 (19 张)

- `apify_user` — 用户
- `apify_actor` — 执行器
- `apify_crawler` — 爬虫（整站采集独立实体，id 与快照/URL 队列 site_id 对齐）
- `apify_run` — 运行记录（`crawler_id` 列关联爬虫 run；crawler run 的 `actor_id=''`）
- `apify_run_log` — 运行日志
- `apify_dataset` / `apify_dataset_item` — 数据集
- `apify_kv_store` — KV 存储
- `apify_request_queue` / `apify_request_queue_item` — 请求队列
- `apify_task` — 保存的任务
- `apify_schedule` — Cron 调度
- `apify_webhook` — Webhook
- `apify_actor_version` — Actor 版本
- `apify_issue` — 问题/Issues
- `apify_review` — 评价/Reviews
- `apify_bookmark` — 书签
- `apify_api_token` — API 令牌
- `kv` — 通用 KV 存储

## 入口 → 引擎 → 产物对照表

| 入口 | 引擎 | 产物 |
|---|---|---|
| `POST /v2/acts/:id/runs`（sourceType=crawlee + mode∈{http,html}） | `runCrawleeConfiguredActor` → 官方 SDK 子进程（CheerioCrawler，run.service.ts 生成 crawlee-main.js） | run dataset `results-<runId>` |
| `POST /v2/acts/:id/runs`（sourceType∈{http,html,browser,list-detail} 其余） | `executeGenericScraper` → ScraperService 进程内（XPath/CSS 双引擎，scraper/scraper.service.ts） | run dataset `results-<runId>` |
| `POST /v2/acts/:id/runs`（sourceType=script） | `runActorProcess` → 官方 SDK 自定义代码子进程 | run dataset `results-<runId>` |
| `POST /v2/crawlers/:id/runs`（input.mode=incremental/full/crawl/parse） | `executeCrawlerRun` → `runSiteCrawler`：CrawlService 批次 + HttpCrawler 子进程快照 → parse.service 离线解析（run.service.ts / crawl/ / parse/） | 快照（data/snapshots/<id>/）+ 固定 dataset `results-<crawlerId>` |
| `POST /v2/sites/:id/parse` | deprecated 别名，内部转 `executeCrawlerRun` | 同 crawler run |
| schedule action `{type:'run_actor'}` / `{type:'run_crawler'}` | 同上对应入口 | 同上 |

## 前端路由结构

```
/apify                      → Dashboard
/apify/store                → Apify Store

/apify/actors               → Actors 列表
/apify/actors/new           → 新建 Actor
/apify/actors/:actorId      → Actor 详情（含 14 个标签子页）
  ├── index                 → Source（默认）
  ├── source                → 源码
  ├── run                   → 运行
  ├── settings              → 设置
  ├── endpoints             → 端点
  ├── input                 → 输入
  ├── information           → 信息
  │   └── information/latest/readme → README 渲染
  ├── runs                  → 运行记录
  ├── runs/:runId           → 运行详情
  ├── builds                → 构建
  ├── builds/:buildVersion  → 构建详情
  ├── versions              → 版本
  ├── integrations          → 集成
  ├── monitoring            → 监控
  ├── statistics            → 统计
  ├── saved-tasks           → 保存的任务
  ├── issues                → 问题
  └── reviews               → 评价

/apify/actors/runs          → 全局 Runs 列表
/apify/actors/runs/:runId   → 运行详情
/apify/actors/tasks         → 保存的任务列表
/apify/actors/tasks/:taskId → 任务详情
/apify/actors/integrations  → 集成列表
/apify/actors/dev           → 开发模式执行器

/apify/my/actors            → 我的执行器（Development）
/apify/my/insights          → 洞察
/apify/my/insights/monetization → 变现洞察
/apify/my/messaging         → 消息

/apify/schedules            → 定时任务列表
/apify/schedules/new        → 新建
/apify/schedules/:id/edit   → 编辑
/apify/schedules/:scheduleId → 详情

/apify/proxy                → 代理
/apify/proxy/groups         → 代理分组
/apify/proxy/http-settings  → HTTP 设置

/apify/storage              → 存储概览
/apify/storage/datasets/:id → 数据集详情
/apify/storage/kv-stores/:id → KV Store 详情
/apify/storage/queues/:id   → 请求队列详情

/apify/billing              → 计费
/apify/settings/:tab?       → 设置
```

## 前端 App 架构

```
main.tsx
  └─ App.tsx
       ├─ AuthProvider (auth/client.tsx)
       │   └─ /api/auth/me → user state
       ├─ ThemeProvider (components/theme-provider.tsx)
       │   └─ 亮/暗主题切换 + localStorage 持久化
       └─ ThemeConfig
            ├─ ConfigProvider (antd theme: algorithm + token + 组件级 token)
            ├─ App (antd 上下文) + MessageBridge (message 桥接)
            └─ RouterProvider (React Router v7)
                 ├─ /login → LoginPage（懒加载）
                 ├─ /register → RegisterPage（懒加载）
                 └─ /apify → apifyRouter (routes/index.tsx)
                      ├─ RefineProvider (providers/index.tsx)
                      └─ ApifyLayout (侧栏 + <Outlet />)
```

## 开发约定

- **文件命名**: React 组件用 `.tsx`，纯逻辑用 `.ts`
- **路径别名**: `@/` → `apify-fed/src/`（Vite resolve alias）
- **组件规范**: 遵循 `.claude/rules/react.md`（目录分区/命名/TS 类型）
- **组件导出**: 公共组件统一通过 `components/index.ts` barrel 导出（组件 + 主题常量 + 图标）
- **API Hooks**: Refine 组件使用 `useTable`/`useList`/`useCreate`/`useDelete` 等 hooks，非 Refine 组件直接使用 `fetch`
- **主题**: 亮/暗主题通过 `useAppTheme` 管理，组件颜色使用 `useAppThemeColors` 或 `theme.ts` 常量
- **错误处理**: 后端统一 `AllExceptionsFilter`，前端通过 `message.error()` 展示
- **类型定义**: 前端 `types/index.ts` 和后端 `schema.ts` 保持同步
- **环境变量**: 后端使用 `.env` 文件（PORT, DEEPSEEK_API_KEY, TURSO_DATABASE_URL 等）

## 共享 UI 组件

所有公共组件位于 `apify-fed/src/components/`，通过 `index.ts` barrel 统一导出：

| 组件 | 说明 |
|------|------|
| `PageHeader` | 页面标题 + 操作按钮容器 |
| `Page` | 页面骨架容器（含 Tab 页签） |
| `StatCard` | 统计卡片 |
| `CardSection` | 卡片区块 |
| `ContentContainer` | 内容容器 |
| `EmptyState` | 空状态 |
| `Skeleton` | 骨架屏（TableSkeleton/CardGridSkeleton/StatCardSkeleton/DetailSkeleton/ListSkeleton） |
| `StatusBadgeIcon` | 状态图标徽章（running/success/failed/pending） |
| `StatusChip` | 状态标签 |
| `BulkActionBar` | 批量操作栏 |
| `RowActions` | 表格行操作菜单 |
| `SideNav` | 侧栏导航（SideNavItem/SideSubItem/SideExpandItem/NavSection） |
| `AiChatPanel` | AI 对话面板 |
| `page-loader` | 全屏/行级加载指示器 |
| `theme.ts` / `theme-provider.tsx` | 主题 Token 与主题状态管理 |
