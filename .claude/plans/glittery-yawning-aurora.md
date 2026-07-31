# 统一字体 / 间距 / 颜色（设计 Token 终扫）

## Context

10 轮迭代后体系已建立（Tailwind 刻度 + @theme token + 共享常量）。用户要求最终统一：消除剩余 ad-hoc 字号/间距/颜色值。注意：ContentContainer 的 `max-w-[1200px]` 已被移除（用户主动修改，页面回归全宽）。

## 探索数据（自查确认）

**字体残留**：`fontSize: '1.25rem'` ×9、`'1.125rem'` ×4、`'1rem'` ×2 → text-xl/text-lg/text-base；`text-[10px]` ×7 保留（无标准档）；`text-[11px]` ×1 → text-xs

**间距残留**：`mb-[1.2rem]` ×11 → mb-5、`mb-[1.6rem]` ×10 → mb-6、`mb-[0.8rem]` ×4 → mb-3、`mt-[2.4rem] mb-[0.4rem]`、`p-[9px]`、`gap-[0.4px]`、`mx-[2.4rem]` 等零星

**颜色残留（hex 计数）**：#999 ×36→neutral-500、#246dff ×20→primary、#22b455 ×18→success、#e03c31 ×15→danger、#6d7178 ×10→neutral-500、#171717 ×10→neutral-900、#d48806 ×9→pending、#f5f5f5 ×8→neutral-100、#d4d4d4/#1e1e1e 保留（代码色）、#f0f0f0 ×6→chip、#e6e8ea ×6→neutral-200、#fff0f0 ×5→failed-bg、#666 ×5→neutral-500、#fff2f0 ×3→failed-bg（漂移）、#e03e3e ×3→failed（漂移）、#919191 ×3→neutral-500、#e8e8e8 ×3→hover、#f6f8fa/#1f2328（GitHub 页）

**状态色漂移**：#e6ffed/#22b455 vs STATUS_DISPLAY #e6f7e6/#1a7d1a vs issues #fff2f0/#e03e3e — 多处不一致

## 方案（映射规则）

### 1. 统一字体
| 残留 | 替换 | 数量 |
|---|---|---|
| `fontSize: '1.25rem'` | `text-xl` | 9 |
| `fontSize: '1.125rem'` | `text-lg` | 4 |
| `fontSize: '1rem'` | `text-base` | 2 |
| `text-[11px]` | `text-xs` | 1 |
| `text-[10px]` | 保留（无标准档） | 7 |

### 2. 统一间距
| 残留 | 替换 | 数量 |
|---|---|---|
| `mb-[1.2rem]` | `mb-5` | 11 |
| `mb-[1.6rem]` | `mb-6` | 10 |
| `mb-[0.8rem]` | `mb-3` | 4 |
| `mt-[2.4rem] mb-[0.4rem]` | `mt-10 mb-1` | 2 |
| `mx-[2.4rem] mb-[1.2rem]` | `mx-10 mb-5` | 1 |
| `gap-[1.2rem] pt-[0.8rem]` | `gap-5 pt-3` | 1 |
| `gap-[0.4px]` / `p-[9px]` / `mt-[0.2rem]` / `mb-[0.4rem]` | `gap-px` / `p-2.5` / `mt-0.5` / `mb-1` | 零星 |

### 3. 统一颜色（核心：状态色全站一致）
- **状态色 map 统一到 @theme 色值**（issues/integrations/runs/store 的 hex map 与 STATUS_DISPLAY 全部对齐）：
  - succeeded: `#e6ffed`/`#22b455`（= @theme success-bg/success，替换漂移的 #e6f7e6/#1a7d1a）
  - failed: `#fff0f0`/`#e03c31`（替换 #fff2f0/#e03e3e 漂移）
  - running: `#e6f4ff`/`#246dff`；pending: `#fffbe6`/`#d48806`；aborted: `#f5f5f5`/`#999`
- **className 硬编码 hex** → neutral/token：#6d7178→neutral-500、#f6f8fa→neutral-50、#1f2328→neutral-900、#e8e8e8→neutral-200、bg-[#f0f5ff]→bg-primary/5
- 内联 style `color:'#999'` 等 → 保留（动态）或 text-neutral-500
- 深色代码块 #1e1e1e/#d4d4d4 保留（代码语义色）

### 4. 未用 @theme token 清理（agent 确认后删 --color-danger 等）

## 验证
1. tsc 0；build
2. Playwright 抽查 10 页面无回归
