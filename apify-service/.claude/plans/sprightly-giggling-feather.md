# 整站采集分类标注 + 快照按菜单分类整理

## Context

整站采集（`apify_crawler`）把全站页面扁平爬下来，快照页是一张无分类的扁平表格，用户无法知道每条链接/每条数据属于哪个栏目。以 yzcity（ggzy.yzcity.gov.cn）为例，菜单「交易信息」下有 4 大类（工程建设 003001 / 政府采购 003002 / 产权交易 003003 / **简易交易 003006**——actor 硬编码分类树遗漏）+ 各自 9/12 位子栏目，URL 内嵌栏目码：

```
列表页: /jyxx/003001/about-trade.html            (6 位大类)
        /jyxx/003001/003001006/about-trade.html   (9 位二级)
详情页: /jyxx/003001/003001006/003001006001/20260724/<uuid>.html  (12 位三级)
        /jyxx/003002/003002003/20260804/<uuid>.html              (无 12 位段, 9 位即叶子)
```

**分类可从 URL 精确推导，配置驱动不硬编码**。目标：
1. **快照页（重点）**：左侧菜单分类树 + 右侧快照列表，按分类整理显示
2. 链接层：每条 `apify_site_url` 知道自己的分类（frontier 页可看）
3. 数据层：dataset item 带 `category` / `categoryCodes`（run-detail 动态列自动显示）

## 设计

### 核心纯函数（新文件 `apify-service/src/crawl/category.ts`）

```ts
export interface CategoryRule {
  name?: string;                    // 规则名（展示用）
  urlPattern?: string;              // 正则，限定 URL 范围；空 = 全站
  codeMap: Record<string, string>;  // 栏目码 → 中文名（码父子前缀嵌套）
}
export function categorizeUrl(url: string, rules: CategoryRule[] | null | undefined):
  { category: string; categoryCodes: string[] } | null
```

算法（对齐 actor 的 `categorize()`，seed/actors/yz-ggzy-trade/main.js:142-152，修正其遗漏 6 位大类码的问题）：
1. 逐规则匹配 `urlPattern`（第一个命中的规则生效）
2. 取 URL path 中长度恰为 6/9/12 位的数字段
3. 贪心前缀链：首段在 codeMap 中，后续段必须 `startsWith` 前一段且在 codeMap 中，否则断链
4. 命中 → `{ category: 码→名 join('/'), categoryCodes: 码数组 }`；无命中 → 下一条规则；全无 → null

### 配置流

`apify_crawler.category_rules` 列 → `crawlerToSiteHttpTemplate()`（crawl/crawler-migration.ts:97 顶层加 `categoryRules`）→ `actor.httpTemplate.categoryRules` → crawl / parse / run 编排共用（与 `parseRules` 同路径，参考 parse.service.ts:56）

### 三级应用点

| 层 | 位置 | 行为 |
|---|---|---|
| 快照层 | `crawl.service.ts importManifest` 快照索引插入（378-391 行 `insertIndexOnly`） | 每 URL `categorizeUrl(url)` → `insertIndexOnly` 带 `category` 落 `apify_snapshot.category` |
| 链接层 | `importManifest` 新链接入队（427-430 行）+ startUrls 入队（228-236 行）+ `parse.service.ts` list 分支入队（211-213 行） | 每条链接 `categorizeUrl(linkUrl)` → enqueue 带 `category` 落 `apify_site_url.category` |
| 数据层 | `parse.service.ts` fields 分支（~232 行） | `categorizeUrl(row.url)` → `item['category']` + `item['categoryCodes']`（item 顶层，不进 `_meta`；URL 确定性推导 → 幂等 hash 安全） |

### 存量回填（幂等）

`runSiteCrawler`（run.service.ts:1492）开头调用 `crawlService.backfillCategories(siteId, rules)`：
`UPDATE apify_site_url / apify_snapshot SET category=? WHERE site_id=? AND category=''`（逐行算）。每次 run 自动补全存量行（yz 现有 963 行），配置变更后也生效。

### 快照页展示（apify-fed/src/pages/crawlers/snapshots.tsx）

布局：`Row` 左树右表 —— 左侧 antd `Tree`（宽 ~260，可滚动），右侧现有表格（保留分页/状态筛选/解析触发）。

- **树数据来源**：crawler 的 `categoryRules` 各规则 codeMap 按键码分层（6 位=根，9 位=子，12 位=孙）→ 树节点标题「中文名 (计数)」
- **节点计数**：来自 stats 新增的 `snapshots.categories: Record<分类路径串, count>` + `snapshots.unclassified`（后端 groupBy category 产出）
- **根节点**：「全部快照」；每个分类子树根为其规则名（如 交易信息）或直接用大类；外加「未分类」叶子（count = unclassified）
- **交互**：点树节点 → `GET .../snapshots?category=<分类路径串>` 过滤列表；点「全部」清空过滤
- **未配置 categoryRules**：树区显示引导 Alert（参照现有解析规则引导 240-253 行），不阻塞表格
- 后端 `listSnapshots` 加 `category?: string` 过滤参数（精确匹配 path 串，未分类 = `category=''` 用特殊值如 `__none__`）

## 文件清单

### 后端 apify-service/src/
1. **database/schema.ts** — 加三列：`apify_crawler.category_rules` TEXT default `'[]'`（parse_rules ~367 旁）；`apify_site_url.category` TEXT default `''`（~398 referrer 旁）；`apify_snapshot.category` TEXT default `''`（~427 url_id 旁）
2. **crawl/category.ts**（新）— `CategoryRule` / `categorizeUrl` 纯函数
3. **crawl/frontier.service.ts** — `enqueueUrls` entry（124 行）加 `category?: string`，insert（135-147 行）落库；`UrlRow`（25-44）+ `mapRow`（462-483）加 `category`
4. **crawl/crawl.service.ts** — `executeSiteCrawl` 读 `actor.httpTemplate.categoryRules` 传 `importManifest`；快照索引插入 + 两处入队计算 category；新增 `backfillCategories(siteId, rules)`；`getSiteStats`（704-729）加 `snapshots.categories` groupBy + `unclassified`
5. **snapshot/snapshot.service.ts** — `insertIndexOnly`（236 行）加 `category` 参数；`listSnapshots`（330 行）加 `category` 过滤；`SnapshotRow` + `mapRow` 加 `category`
6. **parse/parse.service.ts** — `runParsePhase` 读 `categoryRules` 传 `parseOne`；list 分支入队与 fields 分支 item 写分类
7. **crawl/crawler-migration.ts** — `crawlerToSiteHttpTemplate` 参数与返回加 `categoryRules`
8. **crawler/crawler.dtos.ts** — Create/Update DTO 加 `@IsOptional() @IsArray() categoryRules?: unknown[]`
9. **crawler/crawler.service.ts** — toRow 读（~131）、create（~232）、update（~278）持久化 `category_rules`
10. **v2/crawlers.v2.controller.ts** — `toV2Crawler`（33-58）加 `categoryRules`；snapshots 端点（192-193）透传 `category` 查询参数
11. **run/run.service.ts** — `runSiteCrawler`（1492）开头调 `backfillCategories`
12. **crawl/category.spec.ts**（新）— 单测

### 前端 apify-fed/src/
13. **types/index.ts** — `Crawler` 加 `categoryRules?: unknown[]`；`UrlItem` 加 `category?: string`
14. **pages/crawlers/snapshots.tsx** — 左树右表重构：分类树构建（codeMap 分层 + stats 计数）、树节点过滤、未分类节点、未配置引导
15. **pages/crawlers/config.tsx** — parseRules 卡片后加「分类规则」Card：JSON TextArea（复用 parseRulesText 模式 84-86/276-285），initialValues（88-100）与 PUT body（128-142）带 `categoryRules`，空数组显式写（沿用 140-141 注释规则）
16. **pages/crawlers/frontier.tsx** — URL 列后加「分类」列（94-142 columns）

run-detail/output.tsx 与 storage/dataset-detail.tsx 为动态列，自动显示 category，零改动。

## 示例配置（yzcity，验证时写入）

```json
[
  {
    "name": "交易信息",
    "urlPattern": "jyxx",
    "codeMap": {
      "003001": "工程建设", "003001001": "招标公告", "003001002": "变更答疑",
      "003001003": "中标候选人公示", "003001004": "其他公示", "003001005": "中标结果公告",
      "003001006": "招标计划", "003001006001": "房屋市政", "003001006002": "交通",
      "003001006003": "水利", "003001006004": "工业", "003001006005": "其他",
      "003002": "政府采购", "003002001": "招标公告", "003002002": "变更答疑",
      "003002003": "中标公示", "003002004": "其他公示",
      "003003": "产权交易", "003003001": "交易公告", "003003002": "成交公示",
      "003003003": "变更流拍公告",
      "003006": "简易交易", "003006001": "通用二级", "003006002": "通用二级"
    }
  }
]
```

## 验证

1. `cd apify-service && npm run db:push`（加三列）
2. 单测：`npx jest crawl/category` — 覆盖 yz 真实 URL：12 位详情、9 位叶子详情、6/9/12 列表页、无匹配（zwgk 无码表 → null）、多规则 urlPattern 过滤、前缀断链（003001 后接非子码）
3. `curl -X PUT /v2/crawlers/cdbd8cb0-...` 写入示例配置 → `GET` 回读确认
4. 跑一次 run（`mode=full` 或 `mode=crawl`）→ 查 `apify_site_url` / `apify_snapshot` 存量与新行均有 category；`stats` 返回 `snapshots.categories` 分布
5. 前端浏览器验证：快照页左侧分类树（节点计数正确、点节点过滤、未分类节点、未配置引导）、frontier 分类列、run-detail 数据集分类列、config 页保存分类规则
