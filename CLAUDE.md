# Trade Crawlee — Apify 控制台完整实现

## 项目概述

自托管 Apify Console 替代方案，提供 Actor（执行器）管理、采集任务调度、数据存储、Webhook 通知等完整能力。前端基于 React + Ant Design + Refine，后端基于 NestJS + Drizzle ORM + SQLite/Turso。

## 规则

- **禁止加载 `node_modules` 目录** — 读取或搜索任何文件时跳过 `node_modules`，使用项目的 `ignorePatterns` 配置。

## 项目结构

```
trade-crawlee/
├── apify-fed/               # 前端 — React SPA
│   └── src/
│       ├── App.tsx                    # 根组件（路由/主题/Auth）
│       ├── main.tsx                   # 入口
│       ├── globals.css                # 全局样式
│       ├── env.d.ts                   # 环境类型声明
│       ├── auth/                      # JWT 认证（/api/auth/*）
│       │   └── client.tsx             # AuthProvider + useAuth hook
│       ├── components/                # 共享 UI 组件
│       │   ├── AiChatPanel/           # AI 聊天面板
│       │   ├── BulkActionBar/         # 批量操作栏
│       │   ├── CardlessTabs/          # 无卡片标签页
│       │   ├── CreateActorForm/       # 创建 Actor 表单
│       │   ├── FilterBar/             # 筛选栏
│       │   ├── KVEditor/              # KV 编辑器
│       │   ├── PageHeader/            # 页面头部
│       │   ├── Pagination/            # 分页
│       │   ├── RowActions/            # 行操作
│       │   ├── SideNav/               # 侧栏导航组件
│       │   ├── StatusBadge/           # 状态徽章
│       │   ├── Table/                 # 表格封装
│       │   ├── hooks/                 # 公共 hooks
│       │   ├── lib/                   # 工具库
│       │   ├── page-layout/           # 页面布局
│       │   ├── page-loader/           # 加载指示器
│       │   ├── icons.tsx              # SVG 图标集
│       │   ├── theme.ts               # 组件级主题常数
│       │   └── index.ts               # 组件统一导出（THEME/StrokeIcon/ICONS）
│       ├── layouts/                   # 布局组件
│       │   ├── apify-layout.tsx       # Apify 控制台主布局（侧栏 + 主体）
│       │   └── styled.tsx             # 布局样式
│       ├── pages/                     # 页面组件
│       │   ├── actor-detail/          # Actor 详情（路由容器）
│       │   ├── actor-dev/             # 开发模式执行器
│       │   ├── actor-list/            # Actors 列表
│       │   ├── actors/                # Actor 详情子页
│       │   │   ├── source/            #   源码
│       │   │   ├── run.tsx            #   手动运行
│       │   │   ├── run-inline.tsx     #   内联运行
│       │   │   ├── settings.tsx       #   设置
│       │   │   ├── endpoints.tsx      #   端点
│       │   │   ├── input.tsx          #   输入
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
│       │   ├── tasks/                 # 任务列表
│       │   └── components/            # 页面级共享组件
│       ├── providers/                 # Refine Provider 适配层
│       │   ├── index.tsx              # RefineProvider 入口
│       │   ├── data-provider.ts       # CRUD 适配器
│       │   ├── auth-provider.ts       # 认证适配器
│       │   ├── router-provider.ts     # 路由适配器
│       │   ├── notification-provider.ts # 通知适配器
│       │   └── resources.ts           # Refine 资源定义
│       ├── routes/                    # 路由配置
│       │   └── index.tsx              # 完整路由树（React Router v7）
│       ├── theme/                     # 设计系统 Token
│       │   └── index.ts               # space/color/radius/shadow/fontSize
│       └── types/                     # TypeScript 类型定义
│           └── index.ts               # Actor/Run/Dataset/Schedule/Webhook 等
│
├── apify-service/           # 后端 — NestJS
│   ├── src/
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
│
├── start.sh                  # 一键启动脚本（前后端同时启动）
```

## 技术栈

### 前端
- **React 19.2** + TypeScript + Vite 6
- **Ant Design 6** + `@ant-design/icons` + `@ant-design/charts`
- **Refine** (`@refinedev/core`) — 数据层框架
- **React Router 7** — 路由（`createBrowserRouter` + `RouterProvider`）
- **TanStack React Query 5** — 数据查询
- **styled-components** — CSS-in-JS
- **dayjs** — 日期处理
- **prismjs** + **react-simple-code-editor** — 代码编辑器
- **react-js-cron** — Cron 表达式编辑器

### 后端
- **NestJS 11** + TypeScript（`nodenext` module resolution）
- **Drizzle ORM** (`drizzle-orm` + `drizzle-kit`) — ORM
- **SQLite** (libSQL/Turso) — 数据库
- **class-validator/class-transformer** — DTO 校验
- **jsonwebtoken** + **bcryptjs** — JWT 认证
- **cookie-parser** — Cookie 解析
- **dotenv** — 环境变量

## API 规范

### Apify 业务 API
- 基础路径: `/api/apify`
- 响应格式: `{ error_code: 0, data: T, msg?: string }`
- 认证: JWT Token 存储在 Cookie 中

### 认证 API
- 基础路径: `/api/auth`
- 端点: `POST /login`, `POST /register`, `POST /logout`, `GET /me`
- 响应格式同上

### 代理配置
- 前端 Vite 开发服务器代理 `^/api/` → `http://localhost:3002`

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
2. **配置驱动采集**: 四种采集模式（http/html/browser/list-detail）完全由 JSON 配置驱动，无需自定义代码
3. **Refine 适配**: 通过 `providers/data-provider.ts` 将 REST API 适配为 Refine DataProvider，通过 `providers/RefineProvider` 注入 Context，但保留 React Router v7 手写路由
4. **设计系统 Token**: `theme/index.ts` 定义统一 space/color/radius/shadow/fontSize 常量，全站复用
5. **XPath/CSS 双引擎**: `scraper.service.ts` 内置轻量级 XPath 解析器 + 正则 CSS 选择器，无需依赖 puppeteer/cheerio
6. **React Router v7 路由**: 在 `routes/index.tsx` 中定义完整路由树，所有页面组件使用 `React.lazy` 懒加载
7. **独立 Auth 模块**: 认证在独立的 `auth/` 模块，通过 `/api/auth/*` 路径与业务 API 分离，前端通过 `auth/client.tsx` 的 `AuthProvider` 统一管理状态

## 数据库表 (18 张)

- `apify_user` — 用户（新增）
- `apify_actor` — 执行器
- `apify_run` — 运行记录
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
/apify/settings             → 设置
```

## 前端 App 架构

```
main.tsx
  └─ App.tsx
       ├─ AuthProvider (auth/client.tsx)
       │   └─ /api/auth/me → user state
       ├─ ConfigProvider (Ant Design theme)
       └─ RouterProvider (React Router v7)
            ├─ /login  → LoginPage
            ├─ /register → RegisterPage
            └─ /apify → ApifyLayout
                 ├─ RefineProvider (providers/index.tsx)
                 ├─ Sidebar (导航)
                 └─ <Outlet /> → 页面（React.lazy）
```

## 开发约定

- **文件命名**: React 组件用 `.tsx`，纯逻辑用 `.ts`
- **路径别名**: `@/` → `apify-fed/src/`（Vite resolve alias）
- **组件规范**: 遵循 `.claude/rules/react.md`（目录分区/命名/TS 类型）
- **API Hooks**: Refine 组件使用 `useTable`/`useList`/`useCreate`/`useDelete` 等 hooks，非 Refine 组件直接使用 `fetch`
- **错误处理**: 后端统一 `AllExceptionsFilter`，前端通过 `message.error()` 展示
- **类型定义**: 前端 `types/index.ts` 和后端 `schema.ts` 保持同步
- **环境变量**: 后端使用 `.env` 文件（PORT, DEEPSEEK_API_KEY, TURSO_DATABASE_URL 等）

## 共享 UI 组件

所有公共组件位于 `apify-fed/src/components/`，通过 `index.ts` 统一导出 `THEME`/`StrokeIcon`/`ICONS`：

| 组件 | 说明 |
|------|------|
| `SideNav` | 侧栏导航（Item/SubItem/ExpandItem/NavSection） |
| `PageHeader` | 页面标题 + 操作按钮容器 |
| `Table` | 表格封装（含搜索/筛选/排序） |
| `Pagination` | 分页组件 |
| `StatusBadge` | 状态徽章（running/success/failed/pending） |
| `FilterBar` | 筛选栏 |
| `RowActions` | 表格行操作（编辑/删除/运行） |
| `BulkActionBar` | 批量操作栏 |
| `Checkbox` | 复选框组件（styled-components） |
| `CardlessTabs` | 无边框标签页 |
| `KVEditor` | KV 编辑（键值对动态增删） |
| `CreateActorForm` | 创建 Actor 引导表单 |
| `AiChatPanel` | AI 对话面板 |
| `page-layout` | 标准页面布局容器 |
| `page-loader` | 全屏/行级加载指示器 |
