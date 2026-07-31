# 自定义 button → antd Button 改写

## Context

用户选中 apify-layout 的自定义 button，要求 antd 改写。盘点完成：45 个自定义 `<button>`，**21 个可改写为 antd Button**（获得 hover/active/disabled/loading 完整交互），**24 个保留**（underline-tab / pill-tab 需要自定义 active 态、菜单行、搜索条）。

antd v6 Button：`type: default|primary|dashed|link|text`、`size: small(24)/middle(32)/large(40)`、`icon`、`iconPlacement`、`shape`、`className` 透传 ✓。

## 映射规则

| 原形态 | antd Button |
|---|---|
| ghost-icon（size-8 透明 + hover bg） | `<Button type="text" size="middle" icon={...} />` |
| primary 实心 | `<Button type="primary" size="middle" icon={...} />` |
| bordered 浅灰（BTN_SECONDARY） | `<Button type="default" size="middle" iconPlacement="end">` |
| 小尺寸（26-28px） | `size="small"` |
| 无样式按钮（versions） | `<Button size="middle">`（default） |
| 深色底 Copy（modals） | `type="text" size="small"` + className 深色覆盖 |

**保留自定义（24）**：下划线 tab（Page/issues/dashboard RunsTabs）、pill 切换（monitoring/information/reviews/store/AiToggleBtn）、菜单行（apify-layout 用户下拉）、搜索条、TOC 导航。这些的 active 态需 Segmented/Tabs 或保留原生。

## 改写清单（21 处）

1. **apify-layout**（用户选中）：折叠 :151、搜索 :166、通知 :187（红点保留在 children）、展开 :238 → `type="text" size="middle" icon`；头像 :250 保留（圆钮复合）
2. **PageHeader** :35 返回箭头 → text Button
3. **dashboard** :65 → default、:93/:96/:106/:109 → text icon
4. **task-detail** :51 → primary、:59 → default
5. **issues** :113 → primary、:157 → default small
6. **endpoints** :153 → primary（h-9 覆盖）
7. **reviews** :102 → primary、:122 → default small
8. **store** :154 → primary block
9. **Pagination** :54 → default small、:64/:76 → text small icon、:73 省略号 → 保留 span
10. **run-detail/modals** :208 → text small + 深色覆盖
11. **versions** :157/:160/:163 → default middle

## 清理

- `lib/styles.ts` 的 `BTN_GHOST/BTN_SECONDARY/BTN_PRIMARY` 全部改写后无使用者 → 删除常量
- globals.css `.btn/.btn-primary/.btn-secondary/.btn-ghost` 组件类无人使用 → 删除（保留 .card/.th/.td 等）

## 验证

1. tsc 0；build
2. Playwright：侧栏（折叠/搜索/通知/展开）、dashboard、Pagination、versions、store 回归，零 console
