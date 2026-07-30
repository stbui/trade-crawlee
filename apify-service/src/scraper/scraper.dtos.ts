/**
 * 通用采集引擎 — 配置类型定义
 *
 * 支持四种采集模式：
 * - http: HTTP API 采集（JSON 响应解析 + JSONPath 提取）
 * - html: HTML 页面采集（CSS 选择器 / XPath 提取 + 列表遍历）
 * - browser: 浏览器自动化采集（步骤式操作 + 数据提取）
 * - list-detail: 列表→详情页采集（先采列表链接，再跟进详情页采字段）
 */

// ==================== HTTP 采集配置 ====================

/** 认证配置 */
export interface AuthConfig {
  type: 'none' | 'bearer' | 'basic' | 'apiKey';
  bearerToken?: string;
  basicUsername?: string;
  basicPassword?: string;
  apiKeyLocation?: 'header' | 'query';
  apiKeyName?: string;
  apiKeyValue?: string;
}

/** 请求头/参数 KV 对 */
export interface KvPair {
  key: string;
  value: string;
}

/** HTTP 请求配置 */
export interface HttpRequestConfig {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  headers: KvPair[];
  queryParams: KvPair[];
  contentType: 'json' | 'form' | 'text' | 'none';
  jsonBody?: string;
  formBody?: KvPair[];
  textBody?: string;
  auth: AuthConfig;
  timeoutSec: number;
  retryCount: number;
  retryStatuses: number[];
}

// ==================== 数据提取配置 ====================

/** 字段提取配置 */
export interface ExtractField {
  name: string;
  selector: string;        // JSONPath (JSON模式) 或 CSS选择器 (HTML模式)
  attribute?: string;      // HTML属性提取: text | href | src | attr:xxx
  type: 'string' | 'number' | 'boolean' | 'date' | 'auto';
  defaultValue?: unknown;
  required?: boolean;
}

/** 数据提取配置 */
export interface ExtractionConfig {
  type: 'jsonpath' | 'css' | 'full';
  itemSelector?: string;   // CSS 选择器，定位每个重复项（HTML列表页模式）
  fields: ExtractField[];
}

// ==================== 翻页配置 ====================

/** 翻页配置 */
export interface PaginationConfig {
  enabled: boolean;
  type: 'nextUrl' | 'offset' | 'page' | 'cursor';
  /** 从响应中提取下一页 URL 的 JSONPath 或 CSS 选择器 */
  nextUrlSelector?: string;
  /** Offset 翻页参数名 */
  offsetParam?: string;
  /** Offset 起始值 */
  offsetStart?: number;
  /** Offset 步长 */
  offsetStep?: number;
  /** 页码翻页参数名 */
  pageParam?: string;
  /** 起始页码 */
  pageStart?: number;
  /** 最大翻页数 */
  maxPages: number;
  /** 光标翻页参数名 */
  cursorParam?: string;
  /** 从响应中提取下一页光标的路径 */
  cursorPath?: string;
}

// ==================== 浏览器采集配置 ====================

/** 浏览器操作步骤 */
export interface BrowserStep {
  action: 'goto' | 'click' | 'type' | 'wait' | 'extract' | 'screenshot' | 'scroll';
  selector?: string;
  value?: string;
  timeout?: number;
  extractAll?: boolean;
}

/** 浏览器采集配置 */
export interface BrowserConfig {
  url: string;
  steps: BrowserStep[];
}

// ==================== 列表→详情页采集配置 ====================

/** 详情页字段提取配置 */
export interface DetailFieldConfig {
  name: string;
  selector: string;
  attribute?: string;    // text | href | src | html | attr:xxx
  type?: 'string' | 'number' | 'boolean' | 'date' | 'auto';
  defaultValue?: unknown;
}

/** 列表→详情页采集完整配置 */
export interface ListDetailConfig {
  /** 列表页 URL */
  listUrl: string;
  /** 列表项选择器（CSS 或 XPath） */
  itemSelector: string;
  /** 从列表页提取的字段（不含详情页字段） */
  listFields: DetailFieldConfig[];
  /** 详情页链接所在字段名或选择器 */
  linkField: string;
  /** 详情页链接选择器（若与 linkField 不同） */
  linkSelector?: string;
  /** 列表页翻页配置 */
  pagination: PaginationConfig;
  /** 详情页字段配置 */
  detailFields: DetailFieldConfig[];
  /** 详情页公共 URL 前缀，用于补全相对链接 */
  detailUrlPrefix?: string;
  /** 详情页请求延迟（毫秒） */
  detailDelayMs: number;
  /** 详情页并发数 */
  detailConcurrency: number;
  /** 最大详情页采集数 */
  maxDetailItems: number;
}

// ==================== 反反爬配置 ====================

/** 反反爬虫策略配置 */
export interface AntiCrawlConfig {
  /** 随机延迟范围（毫秒） */
  delayMinMs: number;
  delayMaxMs: number;
  /** 自定义 User-Agent 列表，为空则内置默认池 */
  uaPool: string[];
  /** 代理 URL（单个固定代理） */
  proxyUrl?: string;
  /** 代理列表（自动轮换） */
  proxyList?: string[];
  /** 预设 Cookie 字符串 */
  cookieString?: string;
  /** 是否自动跟踪 Set-Cookie */
  persistCookies: boolean;
  /** Referer */
  referer?: string;
  /** 是否自动填充 Referer（上一次请求 URL） */
  autoReferer: boolean;
  /** 被拦截时重试 */
  retryOnBlock: boolean;
}

/** 默认反反爬配置 */
export function createDefaultAntiCrawl(): AntiCrawlConfig {
  return {
    delayMinMs: 1000,
    delayMaxMs: 3000,
    uaPool: [],
    persistCookies: false,
    autoReferer: false,
    retryOnBlock: true,
  };
}

/** 内置 UA 池 */
export const DEFAULT_UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:121.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
];

// ==================== 登录配置 ====================

/** 登录→采集流程配置 */
export interface LoginConfig {
  /** 是否启用登录前置 */
  enabled: boolean;
  /** 登录地址 */
  loginUrl: string;
  /** 登录请求方法 */
  loginMethod: 'POST' | 'GET';
  /** 登录请求体（JSON 字符串或 Form 字符串） */
  loginBody: string;
  /** 登录请求 Content-Type */
  loginContentType: 'json' | 'form';
  /** 认证提取方式 */
  authExtractType: 'cookie' | 'header' | 'jsonpath';
  /** JSONPath 提取 Token 的路径（authExtractType=jsonpath 时） */
  authExtractPath?: string;
  /** 从哪个响应头提取认证信息（authExtractType=header 时，如 'Set-Cookie'） */
  authHeaderName?: string;
  /** Token 前缀（如 'Bearer '） */
  tokenPrefix?: string;
  /** 登录后的验证 URL（检查 session 是否有效） */
  sessionCheckUrl?: string;
  /** 会话检查通过的标记字段或文本 */
  sessionCheckField?: string;
}

export function createDefaultLogin(): LoginConfig {
  return {
    enabled: false,
    loginUrl: '',
    loginMethod: 'POST',
    loginBody: '',
    loginContentType: 'json',
    authExtractType: 'cookie',
  };
}

// ==================== 采集引擎总配置 ====================

/** 通用采集引擎完整配置 */
export interface ScraperConfig {
  /** 采集模式 */
  mode: 'http' | 'html' | 'browser' | 'list-detail';

  /** 起始 URL（可单个或多个） */
  startUrls: { url: string; label?: string }[];

  /** HTTP 请求配置（http/html 模式共用） */
  http: HttpRequestConfig;

  /** 数据提取配置 */
  extraction: ExtractionConfig;

  /** 翻页配置 */
  pagination: PaginationConfig;

  /** 浏览器配置（browser 模式专用） */
  browser?: BrowserConfig;

  /** 列表→详情页配置（list-detail 模式专用） */
  listDetail?: ListDetailConfig;

  /** 反反爬虫策略配置 */
  antiCrawl: AntiCrawlConfig;

  /** 登录前置配置 */
  login: LoginConfig;

  /** 高级设置 */
  advanced: {
    maxItems: number;
    requestDelayMs: number;
    concurrentRequests: number;
    saveRaw: boolean;
  };
}

// ==================== 默认值 ====================

/** 创建默认 HTTP 请求配置 */
export function createDefaultHttpConfig(url?: string): HttpRequestConfig {
  return {
    url: url || '',
    method: 'GET',
    headers: [],
    queryParams: [],
    contentType: 'json',
    jsonBody: '',
    formBody: [],
    textBody: '',
    auth: { type: 'none' },
    timeoutSec: 30,
    retryCount: 3,
    retryStatuses: [500, 502, 503],
  };
}

/** 创建默认提取配置 */
export function createDefaultExtraction(): ExtractionConfig {
  return {
    type: 'full',
    fields: [],
  };
}

/** 创建默认翻页配置 */
export function createDefaultPagination(): PaginationConfig {
  return {
    enabled: false,
    type: 'nextUrl',
    maxPages: 10,
    offsetStart: 0,
    offsetStep: 20,
    pageStart: 1,
  };
}

/** 创建默认列表→详情页采集配置 */
export function createDefaultListDetailConfig(): ListDetailConfig {
  return {
    listUrl: '',
    itemSelector: '',
    listFields: [],
    linkField: 'url',
    pagination: createDefaultPagination(),
    detailFields: [],
    detailUrlPrefix: '',
    detailDelayMs: 1000,
    detailConcurrency: 2,
    maxDetailItems: 50,
  };
}

/** 创建默认完整采集配置 */
export function createDefaultScraperConfig(): ScraperConfig {
  return {
    mode: 'http',
    startUrls: [{ url: '' }],
    http: createDefaultHttpConfig(),
    extraction: createDefaultExtraction(),
    pagination: createDefaultPagination(),
    antiCrawl: createDefaultAntiCrawl(),
    login: createDefaultLogin(),
    advanced: {
      maxItems: 1000,
      requestDelayMs: 500,
      concurrentRequests: 3,
      saveRaw: false,
    },
  };
}

/** 采集执行结果 */
export interface ScraperResult {
  success: boolean;
  itemsCount: number;
  pagesCount: number;
  errors: string[];
  durationMs: number;
}
