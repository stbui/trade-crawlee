# AI 对话面板：URL → 确认 → 生成代码写入编辑器

## Context

Actor 源码编辑器页（`/apify/actors/:actorId/source`）目前没有 AI 辅助能力；现有的 `AiChatPanel` 只在开发模式页（actor-dev）使用，且只有自由聊天输入，无法基于目标网页生成代码。

用户需求：在源码编辑器页实现 AI 对话面板 —— **用户输入目标地址 → 确认 → 后端先抓取页面分析结构 → AI 生成 Crawlee 采集代码 → 写入编辑器**。已确认：① 接入源码编辑器页；② 后端先抓取页面结构再生成（非仅传 URL）。

## 方案总览

| 决策点 | 方案 |
|---|---|
| 后端 API | **扩展现有 `POST /api/ai/generate`**，新增可选 `targetUrl` 字段（不新建端点） |
| 页面抓取 | 新文件 `page-extractor.ts`，**纯 fetch + 正则**提取结构（符合项目零重量解析器依赖哲学，参照 scraper.service.ts 风格） |
| URL 入口 | AiChatPanel 头部下方**常驻「URL 快速生成」区块**（Input + 确认按钮 + 内联错误提示） |
| 源码页开关 | **扩展 Toolbar**，加可选 `aiOpen` / `onToggleAi` props，右侧按钮组前置 `AiToggleBtn` |
| 写入编辑器 | `onApplyCode` → `setCode(newCode)`，**不自动保存**（toast 提示「已应用到编辑器，点击保存写入文件」） |
| 共享类型 | 新建 `apify-fed/src/types/ai.ts`（请求/响应类型） |

## 实施步骤（按序）

### 1. 后端：`apify-service/src/ai/page-extractor.ts`（新建）

零依赖页面抓取 + 结构提取：

- `interface PageStructure`：`url / finalUrl / title / metaDescription / headings(≤10) / sampleLinks(≤10) / linkDomains(≤10) / hasTable / listItemCount / imageCount / textSamples(3×200字) / totalTextLength / hasPagination / htmlLength`
- `fetchPageStructure(targetUrl)`（异步）：
  - 15s 超时（AbortController），超时抛 `BadRequestException('抓取目标页面超时（15 秒），请稍后重试')`
  - UA 头模拟浏览器；非 2xx → `目标页面返回状态码 X，无法抓取`；Content-Type 非 text/html → `目标页面不是 HTML 页面（可能是 JSON/PDF 或接口地址），无法生成代码`
  - 反爬启发式：body 含 `challenge-platform|cf-chl|captcha` 且无 `</html>` → 提示可能受 Cloudflare 验证
  - 内容过短（剥离后 <50 字符）→ 提示空页面/验证码页；网络错误 → `无法访问目标 URL，请检查地址是否正确`
  - SSRF 基础防护：仅 http/https，拦截 localhost/内网 IP
- `extractPageStructure(html, url, finalUrl)`（纯函数）：先剥 `script/style/comment/noscript`，再正则提取 title、meta description（两种属性顺序）、h1-h3 标题、`<a href>` 绝对链接、table/li/img 计数、分页特征（`rel="next"` / 下一页 / page=\d）、最长 3 个 `<p>` 文本块

### 2. 后端：`apify-service/src/ai/ai.dtos.ts`

`GenerateCodeDto` 追加：

```ts
@IsOptional()
@IsUrl({ require_tld: false }, { message: 'targetUrl 必须是合法的 http/https URL' })
targetUrl?: string;
```

（`require_tld: false` 允许内网/本地域名）

### 3. 后端：`apify-service/src/ai/ai.service.ts`

- `generateCode` 增加第 4 个位置参数 `targetUrl?: string`
- 有 `targetUrl` 时先 `await fetchPageStructure(targetUrl)`，生成强化 prompt（JSON 结构 + 要求）：
  1. 启动 URL 必须通过 `input.startUrls` 读取，`inputSchema` 中 startUrls 默认值设为目标 URL
  2. 提取字段/选择器必须与页面结构分析中的真实内容匹配
  3. 若存在列表/分页结构，生成对应提取与翻页逻辑
- 现有 `currentCode` 上下文消息、SYSTEM_PROMPT、JSON 解析逻辑不变

### 4. 后端：`apify-service/src/ai/ai.controller.ts`

一行：`generateCode(body.prompt, body.currentCode, body.inputSchema, body.targetUrl)`。

### 5. 前端：`apify-fed/src/types/ai.ts`（新建）

`AiGenerateRequest { currentCode?; prompt; inputSchema?; targetUrl? }`、`AiGenerateResponse { code; inputSchema; explanation; raw }`。

### 6. 前端：`apify-fed/src/components/AiChatPanel/index.tsx`

- 新增 state：`urlInput`、`urlError`
- 抽取 `doGenerate(payload: AiGenerateRequest)`（原 `handleSend` 的请求体），`handleSend` 复用
- 新增 `handleUrlConfirm`：`new URL()` + 协议校验 → 内联错误提示 → push 用户气泡「请为 <url> 生成采集代码」→ `doGenerate({ currentCode, prompt, inputSchema, targetUrl })`
- 头部下方插入常驻区块（Input `allowClear` + 确认按钮 + 错误红字 `text-failed` + 说明灰字 `text-muted`），确认按钮 disabled 条件 `!urlInput.trim() || loading`
- 自由聊天、清空、代码块 + 「应用到编辑器」按钮逻辑不动

### 7. 前端：`apify-fed/src/pages/actors/source/Toolbar.tsx`

- 引入 `AiToggleBtn`，props 追加可选 `aiOpen?` / `onToggleAi?`
- 右侧按钮组前置：`{onToggleAi && <AiToggleBtn $active={aiOpen} onClick={onToggleAi}>AI</AiToggleBtn>}`

### 8. 前端：`apify-fed/src/pages/actors/source/index.tsx`

- 新增 `const [aiOpen, setAiOpen] = useState(false)`
- `handleApplyCode`：`setCode(newCode)` + `message.success('代码已应用到编辑器，点击保存写入文件')`
- Toolbar 传 `aiOpen` / `onToggleAi`
- 布局：编辑器 flex 容器内追加右侧 `<AiChatPanel open={aiOpen} onToggle currentCode={code} inputSchema={actor?.inputSchema || {}} onApplyCode={handleApplyCode} />`（关闭时 `w-0`，参照 actor-dev 模式）

## 复用清单

- `AiChatPanel` / `AiToggleBtn`（`@/components/AiChatPanel`）— 现有组件直接增强
- `ApiFetch` 风格不动：AiChatPanel 保持裸 fetch + `error_code` 判断（现有模式）
- `actor.inputSchema`（types/index.ts:12）— 已有字段，直接作为面板 `inputSchema` 上下文
- 主题 token：`bg-surface / border-line / text-failed / text-muted / bg-primary/5` 均已定义

## 验证

后端（需 `DEEPSEEK_API_KEY`，`cd apify-service && npm run start:dev`）：
- `curl -X POST http://localhost:3002/api/ai/generate`（带登录 cookie）`{"prompt":"生成采集代码","targetUrl":"https://news.ycombinator.com"}` → 返回 `{ code, inputSchema, explanation }`，code 读 `input.startUrls`，schema 默认值为该 URL
- 非法 URL → 400；JSON 接口（如 `https://api.github.com`）→ 「不是 HTML 页面」；不可达主机 → 「无法访问目标 URL」
- `npm test`（ai 模块 spec 不受影响）

前端（`cd apify-fed && npm run dev`）：
1. 打开源码页 → 工具栏出现 AI 按钮（激活态高亮）→ 点击滑出面板，URL 区块可见
2. 输入 URL → 确认 → 用户气泡 + 「AI 思考中...」→ AI 气泡含代码 + 「应用到编辑器」
3. 点击应用到编辑器 → 代码填入编辑器 + toast 提示 → 保存 → 构建 → 运行
4. 负例：空 URL 确认禁用；`example` 内联报「请输入合法的 http/https 地址」；抓取失败显示中文错误气泡不崩溃
5. 回归：清空后自由聊天流程不受影响；关闭面板编辑器恢复全宽
