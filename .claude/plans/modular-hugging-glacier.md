# 爬虫浏览器渲染支持（Playwright）实现计划

## Context

整站采集爬虫（apify_crawler）执行层只有 HttpCrawler 子进程，`browser_config` 字段与 `SiteBrowserConfig{urlPatterns}` 配置解析链路已存在但执行层未消费——`browser_config` 存了不生效。

目标站点 https://czggzy.czs.gov.cn/ 实测（2026-08-09）：
- HttpCrawler（UA `trade-crawlee/1.0`）拿到 **412 反爬挑战壳页面**（212 字节，0 链接）→ 整站采集只抓到 1 条 URL 即结束
- 反爬为 UA/Header 检测：带浏览器 UA+Referer 的 Node fetch 即得 200 真实页，但静态 HTML 仅 16 个 href（全为 CSS/JS 资源；内容列表在 iframe + JSONP + JS 动态加载）
- **Playwright headless chromium 渲染：412 自动绕过，渲染后 DOM 637 个 a 标签 / 280 个 content_ 内容链接 / 65 个栏目页链接** — 整站采集可行
- 实测坑：goto `waitUntil:'domcontentloaded'` 30s 超时（挑战 JS 阻塞）；`waitUntil:'commit'` + waitForFunction 轮询等待真实标题有效
- 本地浏览器：`~/Library/Caches/ms-playwright/chromium-1223/.../Google Chrome for Testing`（playwright-core 宿主 1.62.1 默认找 1234 不匹配 → **executablePath 注入是必选**）

## 已确认链路（探索结论）

```
crawler.browser_config
  → crawlerToSiteHttpTemplate (crawl/crawler-migration.ts:102, 已传 browser)
  → parseSiteConfig → config.browser (crawl/site-config.ts:122, 已解析)
  → buildSiteCrawlerMainJs(config) (crawl/crawl.service.ts:564) ← 唯一执行缺口
  → runActorProcess spawn env 注入: prepared.env → extraEnv (run.service.ts:1135)
依赖: KNOWN_PACKAGES 有 playwright ^1.52.0 但缺 playwright-core (workspace/package-gen.ts)
importManifest (crawl.service.ts:452) 已把 manifest entry.links 白名单+robots+深度限制后入队
```

## 关键前置事实（Plan agent 发现的坑）

1. **DTO 白名单剥字段**：app.setup.ts:26 `whitelist: true`，Create/UpdateCrawlerDto（crawler.dtos.ts）都无 `browserConfig` 字段 → 前端保存会被 class-validator 静默剥掉，**必须加 DTO 字段**
2. **KNOWN_PACKAGES 缺 `playwright-core`**：模板 import 'playwright-core' 会落入 `'*'` 通配版本 → 补 `playwright-core: '^1.62.1'`，playwright 对齐 `^1.62.1`
3. **版本三方不匹配**：宿主 playwright-core 1.62.1 要 chromium-1234、本地缓存只有 chromium-1223、KNOWN_PACKAGES 的 ^1.52.0 要 chromium-1155（未装）→ 探测 util 必须 glob 任意 revision 并注入 executablePath

## 改动方案

### 1. 后端 apify-service

**a. 新建 `src/crawl/browser-executable.ts`** — `detectBrowserExecutable(): string | null`，探测顺序：
1. 环境变量 `APIFY_BROWSER_EXECUTABLE`（生产/Docker 注入，existsSync 校验）
2. ms-playwright 缓存 glob `chromium-*`（mac `~/Library/Caches/ms-playwright`，linux `~/.cache/ms-playwright`，win `%LOCALAPPDATA%`），**revision 按数字降序取最新**；平台候选：mac `chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`（老目录 `chrome-mac/`）、linux `chrome-linux/chrome`（备选 headless_shell）、win `chrome-win/chrome.exe`
3. 系统浏览器：`/Applications/Google Chrome.app/...`、`/usr/bin/google-chrome`、`chromium` 等
4. 全失败 → null

**b. `src/crawl/crawl.service.ts` — `executeSiteCrawl` env 注入**（321-325 行）：
```ts
const browserExe = config.browser ? detectBrowserExecutable() : null;
env: { ..., ACTOR_BROWSER_EXECUTABLE: browserExe || '' }  // 空串=子进程走 playwright 默认
```

**c. `src/crawl/crawl.service.ts` — `buildSiteCrawlerMainJs` 模板加渲染分支**：
- import 区追加 `import { chromium } from 'playwright-core';`；scriptConfig 追加 `browser: config.browser`
- 常量区：`RENDER_TIMEOUT_MS=30000`、`RENDER_CONCURRENCY=min(maxConcurrency,2)`、`BROWSER_EXECUTABLE=env`、`RENDER_PATTERNS`（编译 try/catch 跳过非法正则，不炸 run）、`shouldRender(url)`
- 浏览器单例：惰性 launch，`chromium.launch({ headless:true, executablePath: BROWSER_EXECUTABLE || undefined, args: linux 加 ['--disable-dev-shm-usage','--no-sandbox'] })`；launch 失败置 null 允许重试
- 页面并发：计数信号量（`renderSlots`，200ms 轮询等待，RENDER_CONCURRENCY=2）
- `renderPage(url)`：`newPage({ userAgent: USER_AGENT })` → `goto(waitUntil:'commit')`（绕 412 阻塞）→ `waitForFunction(title 非空 && a[href]>=10, polling:500, timeout:30s)` → `page.content()` → finally `page.close()`
- **requestHandler 内、静态抓取后插入渲染分支**：`shouldRender(url)` 时 acquire slot → renderPage → 渲染后 finalUrl 再查 SSRF → `storeRenderedSnapshot`（`Buffer.from(html,'utf-8')` → sha256 → gzip → 同 `<yyyy>/<mm>/<sha[0:2]>/<sha>.html.gz` 原子写 → manifest `{...charset:'utf-8', mimeType:'text/html', headers:{}, links, rendered:true}`）→ return；**失败 catch → log.warn 降级落入原静态管线**（不中断、不丢数据）
- 链接提取：抽出共享 `extractLinks(html, baseUrl)`（现 695-709 行 cheerio 逻辑原样搬移，静态/渲染两分支复用）
- Actor.main 收尾：`crawler.run()` 后 `if (browserPromise) await (await browserPromise).close().catch(()=>{})`
- browser 非空时 `requestHandlerTimeoutSecs` 60 → 120
- **模板转义铁律**：生成代码内所有 `` ` `` 写 `` \` ``、所有 `${` 写 `\${`；新代码用单引号拼接 + 普通 function（waitForFunction 回调不引用外层变量）

**d. `src/workspace/package-gen.ts`**：KNOWN_PACKAGES 加 `playwright-core: '^1.62.1'`，playwright `^1.52.0` → `^1.62.1`

**e. `src/crawler/crawler.dtos.ts`**：Create/UpdateCrawlerDto 加 `@IsOptional() @IsObject() browserConfig?: { urlPatterns?: string[] }`

**f. `src/crawl/site-config.ts`**：`validateSiteConfig` 加 urlPatterns 正则编译校验（`new RegExp` try/catch）

### 2. 前端 apify-fed

**`src/pages/crawlers/config.tsx`**：在「抓取策略」与「快照保留策略」Card 之间插「浏览器渲染（SPA）」Card：
- 开关 `Form.Item name="browserEnabled" valuePropName="checked"`（Switch）
- `Form.List name="browserUrlPatterns"` — 复用 startUrls 同款模式（151-170 行），每行 Input + 正则 validator（`new RegExp` try/catch 拒绝非法）
- initial：`browserEnabled: !!(crawler.browserConfig)?.urlPatterns?.length`、`browserUrlPatterns: patterns.length ? patterns : ['']`
- save：`body.browserConfig = v.browserEnabled && patterns.length ? { urlPatterns: patterns } : null`（关闭/空 → null，与 parseSiteConfig 语义一致）
- 类型：types/index.ts:68 `browserConfig: unknown` 细化成 `{ urlPatterns: string[] } | null`

### 不需要改（已就绪）
crawler-migration.ts、run.service.ts（extraEnv）、parseSiteConfig、importManifest、crawlers.v2.controller.ts（已透传 browserConfig）

## 验证步骤（crawler e4cae088-216e-4ea0-a082-ced3fec3c6d2）

1. 编译：`cd apify-service && npx tsc --noEmit`；前端 `cd apify-fed && npx tsc --noEmit`
2. 重启后端，临时验证 `detectBrowserExecutable()` 返回 chromium-1223 路径
3. 配置：`curl -X PUT /v2/crawlers/e4cae088-...` body `{"browserConfig":{"urlPatterns":["^/content_"]}}` → GET 断言 `browserConfig` 非 null（验证 DTO 白名单修复）
4. 全量重采：`POST /v2/crawlers/:id/runs` `{"input":{"mode":"full"}}`（frontier 当前仅 1 条 fetched，必须 full 重置）
5. 观察 run 日志（stderr 语法错误 → 查模板转义）；快照目录快照数显著增长，`gzip -dc` 抽查首页快照为真实 DOM（数百 a 标签）而非 212B 挑战壳
6. `/v2/crawlers/:id/stats` queued 从 1 增长到数百；连续 2-3 轮 incremental，fetched 持续推进（rendered links 入队生效）
7. 负路径：非法正则 `[` 保存被拦截；删 browserConfig 重跑回纯静态（无回归）；清空 executable 跑 → run 不崩、日志「渲染失败,降级静态快照」

## 部署注意（本次不实现，需标注）

Dockerfile（node:22-alpine）无浏览器：生产需 `npx playwright-core install chromium` 或系统 chromium + 环境变量 `APIFY_BROWSER_EXECUTABLE` 注入。
