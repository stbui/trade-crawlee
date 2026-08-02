# AGENTS.md — AI 代理工作指南

该项目是自托管 Apify Console 替代方案。作为 AI 代理，请遵循以下指南。

## 项目心智模型

这是一个 **前后端分离的 Apify 平台克隆**，包含：

- **前端** (`apify-fed/`): React SPA，模拟 apify.com/actors 控制台界面
- **后端** (`apify-service/`): NestJS API，提供 Actor/采集/存储/调度等完整能力

核心业务概念：
- **Actor** = 执行器/爬虫（配置驱动或自定义代码）
- **Run** = 一次执行记录
- **Dataset/KV Store/Request Queue** = 三种存储类型
- **Schedule** = Cron 定时任务
- **Task** = 带预设输入的 Actor 任务

## 重要架构规则

### 1. 源码在文件系统，不在数据库
Actor 源码存储在 `data/actors/<id>/` 目录。数据库 `apify_actor.source_code` 字段不再使用。修改源码需通过 `WorkspaceService` 的 `readFile`/`writeFile` 方法。

### 2. 前端缓存策略
前端通过 Refine DataProvider + TanStack React Query 5 管理缓存：
- **列表类数据**：queryKey-based，默认 staleTime 30s，通过 `useTable`/`useList` 自动管理
- **详情类数据**：通过 `useOne` 获取，默认 staleTime 10s
- **实时数据**：通过 `refetchInterval` 或手动 `refetch` 控制轮询
- **静默刷新**：`useTable`/`useList` 等 hook 返回的 `refetch` 方法默认不触发 loading 状态

### 3. API 响应格式（Apify 官方 API v2）
所有后端接口统一返回（`/v2` 前缀）：
```typescript
成功: { data: T }
失败: { error: { message: string, type: string, data?: unknown } }  // 非 2xx
```
前端 `lib/api-client.ts` 的 `handleResponse` 统一解析（成功取 `json.data`，失败 throw `error.message`）；认证为 `Authorization: Bearer <JWT>`（登录后存 localStorage，键 `apify_token`）。

### 4. 四种采集模式
| mode | 说明 | 提取方式 |
|------|------|----------|
| http | HTTP API 采集 | JSONPath |
| html | HTML 页面采集 | CSS 选择器 / XPath |
| browser | 浏览器自动化 | （实验性，回退到 http） |
| list-detail | 列表→详情页 | 混合模式 |

## 编码规范

### 通用
- 已有 TS 文件保持 `.ts`，已有 TSX 文件保持 `.tsx`
- 已有中文注释的项目文件继续使用中文注释
- 新文件使用英文注释（与 NestJS/React 社区一致）
- 函数/变量使用 camelCase，常量使用 UPPER_SNAKE_CASE
- TypeScript 接口命名使用 PascalCase，前缀 `I` 非必须

### 后端
- 每个 feature module 遵循 NestJS 标准结构：`.controller.ts` / `.service.ts` / `.module.ts` / `.dtos.ts`
- DTO 使用 `class-validator` 装饰器做输入校验
- Service 通过 `DatabaseService` 访问数据库，不直接操作 drizzle client
- 日志使用 NestJS `Logger`，`import { Logger } from '@nestjs/common'`

### 前端
- 组件优先使用 Function Component + hooks
- 数据获取 hooks 遵循 `{ data, loading, refresh }` 三元组模式
- 使用 Refine 的 `useTable`/`useList`/`useCreate`/`useDelete` 等 hooks 代替手写 fetch
- 路由页面组件使用 `React.lazy` 懒加载
- 样式优先使用 Ant Design 组件 + props，次选 styled-components

## 常见任务指南

### 新增一个 API 端点
1. 在后端对应 module 的 `.controller.ts` 添加路由
2. 在 `.service.ts` 添加业务逻辑
3. 如果涉及 DTO，创建或更新 `dto/` 下文件
4. 在前端 `providers/data-provider.ts` 添加方法（遵循 Refine DataProvider 模式），或在页面组件中直接 `fetch`
5. 在前端 `types/index.ts` 更新类型定义（如需要）

### 新增一个页面
1. 在 `apify-fed/src/pages/` 下创建组件（用 `React.lazy` 引入）
2. 在 `apify-fed/src/routes/index.tsx` 添加路由
3. 如果页面需要 Refine CRUD，使用 `useTable` + `providers/data-provider.ts`

### 新增数据库表
1. 在 `apify-service/src/database/schema.ts` 中定义 Drizzle 表
2. 在 `database.service.ts` 的 `TABLE_SQLS` 和 `MIGRATION_SQLS` 中添加对应 SQL
3. 在前端 `types/index.ts` 添加对应 TypeScript 类型

### 调试
- 前端: Vite dev server on `localhost:5173`
- 后端: NestJS on `localhost:3002`（支持热重载 `start:dev`）
- 数据库: `apify-service/data/app.db`，可用 Drizzle Studio (`npm run db:studio`)
- 前端 → 后端代理: Vite 配置 `/v2/*` → `http://localhost:3002`

## 不要做的事情

1. **不要直接在 `apify-service/database.service.ts` 的 `TABLE_SQLS` 中删除已有表 SQL**——那会导致新环境建表失败
2. **不要修改 `apify_actor.source_code` 字段**——源码已迁移到文件系统
3. **不要在前端使用手写 fetch 替代 Refine hooks**——优先使用 `useTable`/`useList`/`useOne`/`useCreate`/`useUpdate`/`useDelete`
4. **不要添加新的 npm 包除非绝对必要**——优先利用已有技术栈能力
5. **不要修改 `vite.config.ts` 的 proxy 配置**——除非后端端口或路径变更
