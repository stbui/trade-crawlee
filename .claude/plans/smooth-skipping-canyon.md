# 工作区目录 & SDK 路径页面配置化

## 背景

当前 `APIFY_WORKSPACE_DIR` 和 `APIFY_SDK_PATH` 仅通过环境变量 / `.env` 文件配置，导致：
- Actor 工作区路径可能指向其他项目（如 `golden-miner-web`），造成运行异常
- 修改配置必须重启服务
- 用户无法通过 UI 查看和修改

目标是：**在设置页面中提供工作区目录和 SDK 路径的配置项，存入数据库 `kv` 表，服务运行时动态读取**。

## 方案概览

复用现有的 `kv` 表（已用于通知偏好存储），新增两个配置键：
- `sys:workspace_dir`
- `sys:sdk_path`

后端新增 `SettingsModule`，提供 `GET/PUT /api/apify/settings/workspace` 接口（仅管理员可操作）。前端在设置页新增「系统」Tab，提供表单配置。

## 涉及文件

### 后端

| 文件 | 操作 | 说明 |
|------|------|------|
| `apify-service/src/settings/settings.module.ts` | 新建 | 模块注册 |
| `apify-service/src/settings/settings.service.ts` | 新建 | 读写 `kv` 表配置 |
| `apify-service/src/settings/settings.controller.ts` | 新建 | `GET/PUT /api/apify/settings/workspace` |
| `apify-service/src/workspace/workspace.service.ts` | 修改 | `getWorkspacePath()` 和 `syncSdk()` 增加 DB 配置源 |

### 前端

| 文件 | 操作 | 说明 |
|------|------|------|
| `apify-fed/src/pages/settings/index.tsx` | 修改 | 新增「系统」Tab，包含工作区路径和 SDK 路径表单 |

## 详细实现

### 后端

#### 1. SettingsService

路径: `apify-service/src/settings/settings.service.ts`

- `getWorkspaceConfig()`: 从 `kv` 表读取 `sys:workspace_dir` 和 `sys:sdk_path`
- `updateWorkspaceConfig(dir, sdkPath)`: 写入 `kv` 表
- 模式参考 `NotificationService`（相同 `kv` 表读写模式）

```typescript
const WORKSPACE_DIR_KEY = 'sys:workspace_dir';
const SDK_PATH_KEY = 'sys:sdk_path';
```

#### 2. SettingsController

路径: `apify-service/src/settings/settings.controller.ts`

- `GET /api/apify/settings/workspace` → `{ workspaceDir, sdkPath }`
- `PUT /api/apify/settings/workspace` → body `{ workspaceDir, sdkPath }`
- 使用 `JwtAuthGuard` + 在方法内检查 `user.role === 'admin'`（已有 PermissionsGuard，但系统设置仅限 admin，直接用角色判断更简洁）

路由前缀: `settings`（位于 `api/apify/settings/workspace`）

#### 3. WorkspaceService 适配

修改 `workspace.service.ts`:
- 注入 `SettingsService`（或 `DatabaseService` 直接查 `kv` 表）
- `getWorkspacePath()`: 改为优先从 `kv` 表读取 → 环境变量 → 默认
- `SDK_SOURCE` 改为方法内动态获取：优先从 `kv` 表 → `process.env.APIFY_SDK_PATH` → 当前硬编码默认值
- 注意避免循环依赖（`SettingsModule` 和 `WorkspaceModule`），可直接在 `WorkspaceService` 中注入 `DatabaseService` 读取 `kv` 表，减少耦合

#### 4. 注册模块

`app.module.ts` 导入 `SettingsModule`

### 前端

在 `settings/index.tsx` 的 `TABS` 数组中新增一个「系统」Tab：

```typescript
// 新增 SystemTab 组件
function SystemTab() {
  // useCustom GET /api/apify/settings/workspace → 回显表单
  // useCustomMutation PUT /api/apify/settings/workspace → 保存
  // 表单包含两个 Input：
  //   工作区目录路径 (workspaceDir)
  //   SDK 文件路径 (sdkPath)
  // 带"恢复默认"按钮，填入默认值
}
```

Tab 配置：
```typescript
{ key: 'system', label: '系统', icon: <SettingOutlined />, component: <SystemTab /> }
```

## 配置优先级

| 层级 | 来源 | 示例 |
|------|------|------|
| 1 (最高) | 数据库 `kv` 表 | `sys:workspace_dir` |
| 2 | 环境变量 | `APIFY_WORKSPACE_DIR` |
| 3 (最低) | 代码默认值 | `resolve(process.cwd(), 'data/actors')` |

## 验证

1. 后端启动 → 访问 `GET /api/apify/settings/workspace` → 返回当前配置
2. 前端设置页「系统」Tab → 修改路径 → 保存 → 提示成功
3. 重新查询 → 返回新值
4. 启动一个 Actor 运行 → 确认 `WorkspaceService.getWorkspacePath()` 使用新路径
5. 点击「恢复默认」→ 清空 DB 配置 → 确认回退到环境变量/默认值
