# Refine 规范化重构计划

## 背景

前端目前有三套并行的数据获取方式：`src/services/` 自定义 hooks、Refine hooks（部分页面）、原始 `fetch()`。后端部分列表端点缺少 Refine DataProvider 所需的 `total` 字段，且 DataProvider 发的分页参数 `offset/limit` 与后端预期的 `page/pageSize` 不匹配。

## Phase 1: DataProvider 分页修复

**文件:** `src/providers/data-provider.ts`

将 `toOffsetLimit()` 改为发送 `page`/`pageSize` 以匹配后端约定。

```ts
// 改前: queryParams.set('offset', ...) / queryParams.set('limit', ...)
// 改后: queryParams.set('page', ...) / queryParams.set('pageSize', ...)
```

## Phase 2: App.tsx 与 Provider 清理

**文件:** `src/App.tsx` / `src/providers/index.tsx` / `src/layouts/apify-layout.tsx`

- `App.tsx`: 移除外层的 `QueryClientProvider`（Refine 内部自建），精简为 `AuthProvider > ThemeConfig > RouterProvider`
- `providers/index.tsx`: `RefineWrapper` → `RefineProvider`，`staleTime` 改为 5min 匹配原配置
- `apify-layout.tsx`: 更新导入名

## Phase 3: 后端端点标准化

补齐缺少 `total` 的列表端点：

| Controller | 当前 | 改为 |
|---|---|---|
| webhook.controller.ts | `{ items }` | `{ items, total }` + page/pageSize 分页 |
| kv-stores.controller.ts | `{ items }` | `{ items, total }` + 分页 |
| request-queues.controller.ts | `{ items }` | `{ items, total, page, pageSize }` |
| bookmarks.controller.ts | 纯数组 | `{ items, total }` |
| api-tokens.controller.ts | `{ items }` | `{ items, total }` |
| actor.controller.ts (builds/versions) | `{ items }` | `{ items, total }` |
| datasets.controller.ts | `{ items }` | `{ items, total }` + 分页 |

每个需新增 `getXxxCount()` service 方法，controller 加 `@Query('page')` / `@Query('pageSize')`。

## Phase 4a: 页面迁移 — 只读替换（低风险）

统一替换模式：
```ts
// 旧的 service hook
const { data, loading, refresh } = useProxyList();
// 替换为 Refine
const { query: q, result: r } = useList({ resource: 'proxies', pagination: { mode: 'off' } });
const data = (r?.data ?? []) as Proxy[];
const loading = q?.isLoading ?? false;
const refresh = q?.refetch ?? (() => {});
```

| 文件 | 替换 |
|---|---|
| `proxy/groups.tsx` | `useProxyList` → `useList` |
| `proxy/index.tsx` | `useProxyList` → `useList` |
| `actors/run-inline.tsx` | `useRunList` → `useList` + `invalidateCache` → `useInvalidate` |
| `actors/saved-tasks.tsx` | `useTaskList` → `useList`, `useTaskRun` → `useCustomMutation` |
| `actors/issues.tsx` | `useIssueList` → `useList`, CRUD → `useCreate`/`useUpdate`/`useDelete` |
| `actors/reviews.tsx` | `useReviewList` → `useList`, `createReviewReq` → `useCreate` |
| `store/index.tsx` | `useActorRun` → `useCustomMutation` |

## Phase 4b: 页面迁移 — 含突变的页面（中风险）

| 文件 | 替换 |
|---|---|
| `integrations/index.tsx` | `useWebhookList/Create/Update/Delete` → Refine hooks |
| `actors/integrations.tsx` | `useWebhookList`/`useScheduleList` → `useList` |
| `settings/index.tsx` | `useProfile`/`useNotifPrefs` → `useOne`/`useCustom` |
| `run-detail/index.tsx` | 6 个 service hooks → `useOne`/`useList`/`useCustomMutation` |

## Phase 4c: Infrastructure cleanup

| 文件 | 替换 |
|---|---|
| `storage/dataset-detail.tsx` | `invalidateCache` → `useInvalidate`, 移除 `BASE` 导入 |
| `actors/source/index.tsx` | `invalidateCache` → `useInvalidate` |

## Phase 4d: 原始 fetch 替换

| 文件 | 替换 |
|---|---|
| `storage/tabs/datasets-tab.tsx` | `fetch DELETE` → `useDelete` |
| `storage/tabs/kv-stores-tab.tsx` | `fetch DELETE` → `useDelete` |
| `storage/tabs/request-queues-tab.tsx` | `fetch DELETE` → `useDelete` |
| `schedules/detail.tsx` | `fetch` 全部替换为 Refine hooks |
| `schedules/new.tsx` / `schedules/edit.tsx` | 审查并替换 |

## Phase 5: 删除 services/ 目录

在 Phase 4 全部完成后，删除 `src/services/` 下 10 个文件。

验证: `grep -rn "from '@/services'" src/` 应无结果。

## Phase 6: 审查 actors/* 子页面

逐一检查 `actors/information.tsx` / `input.tsx` / `settings.tsx` / `builds.tsx` / `monitoring.tsx` / `statistics.tsx` / `versions.tsx` / `endpoints.tsx` / `run.tsx` 是否还有遗留的服务 hook 或原始 fetch。

## Phase 7: 最终清理

- 删除 `src/providers/refine/`（空目录）
- Vite 配置加 `VITE_API_BASE_URL` 环境变量

## 验证方式

1. `npm run lint` 通过
2. `npm run dev` 正常启动
3. 手动测试 3 个关键页面：Actor 列表（分页）、Run 详情（useOne）、Schedules（CRUD）
4. `grep -rn "from '@/services'" src/` 零结果
