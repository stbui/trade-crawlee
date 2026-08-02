/**
 * Crawlee 适配器 — 让 Crawlee 框架（Apify 官方爬虫框架）直连宿主存储
 *
 * 用法（Actor 源码）:
 *   import { ActorKit } from '../sdk/actor-kit.mjs';
 *   import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
 *
 *   const { CheerioCrawler, RequestQueue, Dataset, KeyValueStore, log } = await setupCrawlee();
 *   await ActorKit.main(async () => {
 *     const queue = await RequestQueue.open();          // → queue_run_<runId>
 *     const crawler = new CheerioCrawler({
 *       requestQueue: queue,
 *       async requestHandler({ request, $ }) {
 *         await Dataset.pushData({ url: request.url, title: $('title').text().trim() });
 *       },
 *     });
 *     await crawler.run();
 *   });
 *
 * 实现 Crawlee 3.17 StorageClient 接口，存储全部落到宿主 REST API:
 *   - Dataset.pushData()        → POST /api/datasets/:id/items
 *   - KeyValueStore.setValue()  → POST /api/kv-stores
 *   - RequestQueue.open()       → queue_run_<runId>（命名队列 queue_run_<runId>_<name>）
 *   - 日志 → stdout [level] 前缀协议（宿主 run.service 解析进 apify_run_log）
 *   - PlaywrightCrawler → 探测系统 Chrome，无需下载浏览器二进制
 */

import { existsSync } from 'node:fs';
// PlaywrightCrawler 依赖：@crawlee/playwright 将 playwright 声明为 peerDependency（npm 不自动装），
// 显式导入确保依赖分析为其生成依赖（无浏览器二进制，运行时用系统 Chrome）
import 'playwright';

// ==================== 运行上下文 ====================

const _env = {
  runId: typeof process !== 'undefined' ? process.env?.ACTOR_RUN_ID || '' : '',
  datasetId: typeof process !== 'undefined' ? process.env?.ACTOR_DATASET_ID || '' : '',
  kvStoreId: typeof process !== 'undefined' ? process.env?.ACTOR_DEFAULT_KV_STORE_ID || '' : '',
  queueId: typeof process !== 'undefined' ? process.env?.ACTOR_DEFAULT_REQUEST_QUEUE_ID || '' : '',
  baseUrl: ((typeof process !== 'undefined' ? process.env?.ACTOR_API_BASE_URL : null) || 'http://127.0.0.1:3002').replace(/\/+$/, ''),
  token: typeof process !== 'undefined' ? process.env?.ACTOR_API_TOKEN || '' : '',
};

/** 命名存储 id 约定：kv_run_<runId>_<name> / queue_run_<runId>_<name>（与宿主角级联清理模式对齐） */
const namedKvId = (name) => `kv_run_${_env.runId}_${name}`;
const namedQueueId = (name) => `queue_run_${_env.runId}_${name}`;

// ==================== HTTP 客户端 ====================

const _httpTimeout = 30000;

/**
 * 宿主 API 调用：自动注入 Authorization，解包 { error_code, data } 响应格式。
 * 与 actor-kit 的 _apiCall 差异：HTTP 层失败/业务错误时抛异常（crawlee 需要感知失败以触发重试）。
 */
async function _api(method, path, body = null) {
  const url = `${_env.baseUrl}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (_env.token) headers['Authorization'] = `Bearer ${_env.token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), _httpTimeout);

  try {
    const opts = { method, headers, signal: controller.signal };
    if (body !== null) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    clearTimeout(timer);

    const text = await res.text();
    if (!text) return null;

    let json;
    try { json = JSON.parse(text); } catch { return null; }

    if (json && typeof json === 'object' && 'error_code' in json) {
      if (json.error_code !== 0) {
        throw new Error(`[CrawleeAdapter] API 错误 (${method} ${path}): ${json.msg || '未知错误'}`);
      }
      return json.data !== undefined ? json.data : null;
    }
    return json;
  } catch (err) {
    if (err && typeof err === 'object' && err.name === 'AbortError') {
      throw new Error(`[CrawleeAdapter] 请求超时: ${method} ${path}`);
    }
    throw err;
  }
}

/** 合成 crawlee 存储 info 对象（时间字段为 Date） */
function _makeInfo(id, name, extra = {}) {
  const now = new Date();
  return {
    id,
    name: name ?? id,
    createdAt: now,
    modifiedAt: now,
    accessedAt: now,
    ...extra,
  };
}

// ==================== 日志对接 ====================

/**
 * 宿主日志协议：console.log('[log]'/'[warn]'/'[error]'/'[debug]' + ' ' + message)
 * @apify/log 的 LogLevel: OFF=0 ERROR=1 SOFT_FAIL=2 WARNING=3 INFO=4 DEBUG=5 PERF=6
 */
const TradeLogger = {
  log(level, message, data, exception, opts = {}) {
    // @apify/log: PERF=6 DEBUG=5 INFO=4 WARNING=3 SOFT_FAIL=2 ERROR=1 OFF=0
    const tag = level >= 5 ? 'debug' : level >= 4 ? 'info' : level >= 3 ? 'warn' : level >= 1 ? 'error' : 'info';
    const prefix = tag === 'info' ? '[log]' : `[${tag}]`;
    let line = message == null ? '' : String(message);

    const extras = [];
    if (data && typeof data === 'object') {
      try { extras.push(JSON.stringify(data)); } catch { /* 忽略序列化失败 */ }
    }
    if (exception) extras.push(exception?.stack || exception?.message || String(exception));
    if (extras.length > 0) line += ' ' + extras.join(' ');

    console.log(prefix, line);
  },
};

// ==================== Dataset ====================

/** 宿主存储 id 形态判断（crawlee getOrCreate 收到已存在 id 时直接透传） */
const isDatasetId = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) || /^ds_/.test(s);

class TradeDatasetCollectionClient {
  async list() {
    return { total: 0, count: 0, offset: 0, limit: 0, items: [] };
  }

  async getOrCreate(name) {
    if (!name || name === 'default') {
      if (!_env.datasetId) throw new Error('[CrawleeAdapter] ACTOR_DATASET_ID 未设置');
      return _makeInfo(_env.datasetId, 'default');
    }
    if (isDatasetId(name)) return _makeInfo(name, undefined);
    // 命名 dataset：宿主真实创建（per-run 语义，随 run 级联删除）
    const data = await _api('POST', '/api/datasets', { name });
    if (!data?.id) throw new Error(`[CrawleeAdapter] 创建 dataset 失败: ${name}`);
    return _makeInfo(data.id, name);
  }
}

class TradeDatasetClient {
  constructor(id) {
    this._id = id;
  }

  async get() {
    let d;
    try {
      d = await _api('GET', `/api/datasets/${this._id}`);
    } catch {
      // 404 → 存储不存在，让 crawlee 走 getOrCreate
      return undefined;
    }
    if (!d) return undefined;
    return _makeInfo(d.id, d.name || undefined, {
      itemCount: d.itemCount ?? 0,
      actId: d.actorId,
      actRunId: d.runId,
    });
  }

  async update() {
    return {};
  }

  async delete() {
    await _api('DELETE', `/api/datasets/${this._id}`);
  }

  async downloadItems() {
    const d = await _api('GET', `/api/datasets/${this._id}/export?format=json`);
    return Buffer.from(typeof d === 'string' ? d : JSON.stringify(d ?? ''));
  }

  async listItems(options = {}) {
    const { offset = 0, limit = 100, desc = false } = options || {};
    const page = Math.floor(offset / Math.max(limit, 1)) + 1;
    const d = await _api('GET', `/api/datasets/${this._id}/items?page=${page}&pageSize=${limit}`);
    if (!d) return { total: 0, count: 0, offset, limit, desc, items: [] };
    const items = (d.items || []).map((i) => i.data);
    return { total: d.total ?? items.length, count: items.length, offset, limit, desc, items };
  }

  async pushItems(items) {
    // crawlee 传入的可能是 JSON 字符串（单个对象或数组的序列化，见 Dataset.pushData 的 chunkBySize）
    let arr;
    if (typeof items === 'string') {
      const parsed = JSON.parse(items);
      arr = Array.isArray(parsed) ? parsed : [parsed];
    } else {
      arr = Array.isArray(items) ? items : [items];
    }
    await _api('POST', `/api/datasets/${this._id}/items`, { items: arr });
  }
}

// ==================== KeyValueStore ====================

class TradeKeyValueStoreCollectionClient {
  async list() {
    return { total: 0, count: 0, offset: 0, limit: 0, items: [] };
  }

  getOrCreate(name) {
    if (!name || name === 'default') {
      if (!_env.kvStoreId) throw new Error('[CrawleeAdapter] ACTOR_DEFAULT_KV_STORE_ID 未设置');
      return _makeInfo(_env.kvStoreId, 'default');
    }
    // 已是宿主 store id（kv_run_ 前缀）→ 按 id 打开，直接透传
    if (String(name).startsWith('kv_run_')) return _makeInfo(name, undefined);
    // 命名 KV store：命名约定 kv_run_<runId>_<name>（首次写入时宿主 upsert 自动创建）
    return _makeInfo(namedKvId(name), name);
  }
}

class TradeKeyValueStoreClient {
  constructor(id) {
    this._id = id;
  }

  async get() {
    // 宿主 KV store 为宽松模型（写入时自动创建），无存在性概念；
    // 返回 undefined 让 crawlee 走 getOrCreate 完成默认名/命名映射
    return undefined;
  }

  async update() {
    return {};
  }

  async delete() {
    await _api('DELETE', `/api/kv-stores/${encodeURIComponent(this._id)}`);
  }

  async listKeys(options = {}) {
    const { limit = 100, exclusiveStartKey, prefix } = options || {};
    const d = await _api('GET', `/api/kv-stores/${encodeURIComponent(this._id)}`);
    const entries = (d?.items || []).map((k) => ({ key: k.key, size: k.size ?? 0 }));
    let filtered = entries;
    if (prefix) filtered = filtered.filter((k) => k.key.startsWith(prefix));
    if (exclusiveStartKey) {
      const idx = filtered.findIndex((k) => k.key === exclusiveStartKey);
      if (idx !== -1) filtered = filtered.slice(idx + 1);
    }
    const items = filtered.slice(0, limit);
    const isTruncated = filtered.length > limit;
    return {
      count: items.length,
      limit,
      exclusiveStartKey,
      isTruncated,
      nextExclusiveStartKey: isTruncated ? items[items.length - 1].key : undefined,
      items,
    };
  }

  async recordExists(key) {
    const record = await this.getRecord(key);
    return !!record;
  }

  async getRecord(key, options = {}) {
    let d;
    try {
      d = await _api('GET', `/api/kv-stores/${encodeURIComponent(this._id)}?key=${encodeURIComponent(key)}`);
    } catch {
      return undefined;
    }
    if (!d) return undefined;

    const contentType = String(d.contentType || 'json');
    const ct = contentType.toLowerCase();
    let value = d.value;
    if (options.buffer || options.stream) {
      value = Buffer.from(String(value ?? ''), 'base64');
    } else if (ct.includes('json')) {
      // crawlee 默认 contentType 为 'application/json; charset=utf-8'
      try { value = JSON.parse(value); } catch { /* 非 JSON 字符串保持原样 */ }
    } else if (ct.startsWith('text')) {
      value = String(value ?? '');
    } else {
      // 二进制（宿主截图等以 base64 存储）
      value = Buffer.from(String(value ?? ''), 'base64');
    }
    return { key: d.key, value, contentType };
  }

  async setRecord(record, options = {}) {
    const { key, value, contentType = 'json' } = record;
    let v = value;
    if (Buffer.isBuffer(value)) v = value.toString('base64');
    else if (typeof value === 'object' && value !== null) v = JSON.stringify(value);
    else v = String(value);
    await _api('POST', '/api/kv-stores', {
      storeId: this._id,
      storeName: this._id,
      key,
      value: v,
      contentType,
    });
  }

  async deleteRecord(key) {
    await _api('DELETE', `/api/kv-stores/${encodeURIComponent(this._id)}?key=${encodeURIComponent(key)}`);
  }
}

// ==================== RequestQueue ====================

class TradeRequestQueueCollectionClient {
  async list() {
    return { total: 0, count: 0, offset: 0, limit: 0, items: [] };
  }

  async getOrCreate(name) {
    if (!name || name === 'default') {
      if (!_env.queueId) throw new Error('[CrawleeAdapter] ACTOR_DEFAULT_REQUEST_QUEUE_ID 未设置');
      return _makeInfo(_env.queueId, 'default');
    }
    // 已是宿主队列 id（queue_run_ 前缀）→ 按 id 打开，直接透传
    if (String(name).startsWith('queue_run_')) return _makeInfo(name, undefined);
    // 命名队列：宿主幂等创建（随 run 级联删除，queue_run_<id>_% 模式已覆盖）
    const queueId = namedQueueId(name);
    await _api('POST', '/api/request-queues', { name, queueId });
    return _makeInfo(queueId, name);
  }
}

class TradeRequestQueueClient {
  constructor(id) {
    this._id = id;
  }

  async get() {
    const info = await _api('GET', `/api/request-queues/${this._id}/info`);
    if (!info) return undefined;
    return _makeInfo(info.id, info.name, {
      totalRequestCount: info.total ?? 0,
      handledRequestCount: info.handled ?? 0,
      pendingRequestCount: info.pending ?? 0,
    });
  }

  async update() {
    return {};
  }

  async delete() {
    await _api('DELETE', `/api/request-queues/${this._id}`);
  }

  async listHead(options = {}) {
    const limit = options?.limit ?? 1;
    const d = await _api('GET', `/api/request-queues/${this._id}/head?limit=${Math.max(1, limit)}`);
    const items = (d?.items || []).map((i) => ({
      id: i.id,
      retryCount: i.retryCount ?? 0,
      uniqueKey: i.uniqueKey,
      url: i.url,
      method: i.method ?? 'GET',
    }));
    return { limit, queueModifiedAt: new Date(d?.queueModifiedAt || Date.now()), items };
  }

  async addRequest(request, options = {}) {
    const d = await _api('POST', `/api/request-queues/${this._id}`, {
      url: request.url,
      uniqueKey: request.uniqueKey ?? request.url,
      method: request.method || 'GET',
      headers: request.headers || {},
      payload: request.payload || '',
      priority: request.priority || 0,
      maxRetries: request.maxRetries ?? 3,
    });
    // 宿主对重复 uniqueKey 返回 null → 视为已存在
    if (!d) return { wasAlreadyPresent: true, wasAlreadyHandled: false, requestId: '' };
    return { wasAlreadyPresent: false, wasAlreadyHandled: false, requestId: d.id };
  }

  async batchAddRequests(requests, options = {}) {
    const list = requests || [];
    if (list.length === 0) return { processedRequests: [], unprocessedRequests: [] };

    // 优先走宿主批量端点（单次往返）；旧宿主无端点时回退逐条 addRequest
    try {
      const d = await _api('POST', `/api/request-queues/${this._id}/batch`, {
        requests: list.map((r) => ({
          url: r.url,
          uniqueKey: r.uniqueKey ?? r.url,
          method: r.method || 'GET',
          headers: r.headers || {},
          payload: r.payload || '',
          priority: r.priority || 0,
          maxRetries: r.maxRetries ?? 3,
        })),
      });
      if (d && Array.isArray(d.added)) {
        return {
          processedRequests: (d.added || []).map((a) => ({
            uniqueKey: a.uniqueKey,
            requestId: a.id,
            wasAlreadyPresent: false,
            wasAlreadyHandled: false,
          })),
          unprocessedRequests: (d.duplicated || []).map((u) => ({
            uniqueKey: u.uniqueKey,
            url: u.url,
          })),
        };
      }
    } catch {
      // 旧宿主（404）→ 回退逐条
    }

    const processedRequests = [];
    const unprocessedRequests = [];
    for (const r of list) {
      const res = await this.addRequest(r, options);
      if (res.wasAlreadyPresent) {
        unprocessedRequests.push({ uniqueKey: r.uniqueKey ?? r.url, url: r.url });
      } else {
        processedRequests.push({
          uniqueKey: r.uniqueKey ?? r.url,
          requestId: res.requestId,
          wasAlreadyPresent: false,
          wasAlreadyHandled: false,
        });
      }
    }
    return { processedRequests, unprocessedRequests };
  }

  async getRequest(id) {
    let d;
    try {
      d = await _api('GET', `/api/request-queues/${this._id}/items/${id}`);
    } catch {
      return undefined;
    }
    if (!d) return undefined;
    const request = {
      id: d.id,
      url: d.url,
      uniqueKey: d.uniqueKey,
      method: d.method ?? 'GET',
      headers: d.headers || {},
      payload: d.payload || '',
      retryCount: d.retryCount ?? 0,
      maxRetries: d.maxRetries ?? 3,
      status: d.status ?? 'pending',
    };
    if (d.errorMessages?.length) request.errorMessages = d.errorMessages;
    if (d.handledAt) request.handledAt = d.handledAt;
    return request;
  }

  async updateRequest(request, options = {}) {
    const body = {};
    if (request.url !== undefined) body.url = request.url;
    if (request.uniqueKey !== undefined) body.uniqueKey = request.uniqueKey;
    if (request.method !== undefined) body.method = request.method;
    if (request.headers !== undefined) body.headers = request.headers;
    if (request.payload !== undefined) body.payload = request.payload;
    if (request.priority !== undefined) body.priority = request.priority;
    if (request.retryCount !== undefined) body.retryCount = request.retryCount;
    if (request.maxRetries !== undefined) body.maxRetries = request.maxRetries;
    if (request.errorMessages !== undefined) body.errorMessages = request.errorMessages;
    if (request.handledAt !== undefined) body.handledAt = request.handledAt;

    const d = await _api('PUT', `/api/request-queues/${this._id}/items/${request.id}`, body);
    if (!d) throw new Error(`[CrawleeAdapter] updateRequest 失败: item ${request.id} 不存在`);
    return {
      wasAlreadyPresent: false,
      wasAlreadyHandled: !!d.wasAlreadyHandled,
      requestId: d.requestId,
    };
  }

  async deleteRequest(id) {
    // 宿主无单条删除端点；crawlee 3.17 热路径不调用
  }

  // ===== RequestQueueV2 锁语义（CheerioCrawler/PlaywrightCrawler 3.17 使用） =====

  /**
   * 锁定并取出队头 N 个请求。
   * 优先走宿主原子批量端点（单条 UPDATE RETURNING，一次往返）；旧宿主无端点时回退逐条 fetch-next。
   */
  async listAndLockHead(options = {}) {
    const { limit = 1, lockSecs = 300 } = options || {};
    const max = Math.max(1, limit);

    try {
      const d = await _api('POST', `/api/request-queues/${this._id}/list-and-lock-head`, { limit: max });
      if (d && Array.isArray(d.items)) {
        const items = (d.items || []).map((r) => ({
          id: r.id,
          uniqueKey: r.uniqueKey,
          url: r.url,
          method: r.method ?? 'GET',
          retryCount: r.retryCount ?? 0,
        }));
        return {
          limit: max,
          queueModifiedAt: new Date(d.queueModifiedAt || Date.now()),
          hadMultipleClients: false,
          queueHasLockedRequests: items.length >= max,
          items,
        };
      }
    } catch {
      // 旧宿主（404）→ 回退逐条
    }

    const items = [];
    for (let i = 0; i < max; i++) {
      const r = await _api('POST', `/api/request-queues/${this._id}/fetch-next`);
      if (!r) break;
      items.push({
        id: r.id,
        uniqueKey: r.uniqueKey,
        url: r.url,
        method: r.method ?? 'GET',
        retryCount: r.retryCount ?? 0,
      });
    }
    return {
      limit: max,
      queueModifiedAt: new Date(),
      hadMultipleClients: false,
      queueHasLockedRequests: items.length >= max,
      items,
    };
  }

  /** 延长锁：宿主 processing 不超时，返回足够远的未来即可 */
  async prolongRequestLock(id, options = {}) {
    return { lockExpiresAt: new Date(Date.now() + (options?.lockSecs ?? 300) * 1000) };
  }

  /** 释放锁：仅 processing 状态需回 pending（已 pending/handled 无需操作，避免重复 retry_count+1） */
  async deleteRequestLock(id, options = {}) {
    try {
      const r = await this.getRequest(id);
      if (!r) return;
      if (r.handledAt || (r.status && r.status === 'pending')) return;
      await _api('PUT', `/api/request-queues/${this._id}/items/${id}`, {});
    } catch {
      // 请求可能已 handled，忽略
    }
  }
}

// ==================== StorageClient 与入口 ====================

class TradeStorageClient {
  datasets() {
    return new TradeDatasetCollectionClient();
  }

  dataset(id) {
    return new TradeDatasetClient(id);
  }

  keyValueStores() {
    return new TradeKeyValueStoreCollectionClient();
  }

  keyValueStore(id) {
    return new TradeKeyValueStoreClient(id);
  }

  requestQueues() {
    return new TradeRequestQueueCollectionClient();
  }

  requestQueue(id, options = {}) {
    return new TradeRequestQueueClient(id);
  }

  /** no-op：crawlee 打开存储时会调用 purge，防误清默认存储 */
  async purge() {}

  async teardown() {}

  async setStatusMessage() {}
}

// ==================== 浏览器（PlaywrightCrawler） ====================

/**
 * 探测系统 Chrome/Chromium，避免下载 playwright 浏览器二进制。
 * 命中后设置 CRAWLEE_CHROME_EXECUTABLE_PATH（crawlee 的 PlaywrightCrawler 会传给 launchOptions.executablePath）。
 * 必须在 import('crawlee') 之前设置，确保 Configuration 单例读取到。
 */
function detectChromeExecutablePath() {
  if (typeof process !== 'undefined' && process.env?.PLAYWRIGHT_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ];
  for (const p of candidates) {
    try {
      if (existsSync(p)) return p;
    } catch {
      // 忽略
    }
  }
  return '';
}

/** 代理列表：宿主从 Actor 配置注入（逗号分隔），供 ProxyConfiguration 使用 */
function readProxyUrls() {
  const raw = typeof process !== 'undefined' ? process.env?.ACTOR_PROXY_URLS || '' : '';
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

let _setupPromise = null;

/**
 * 注入 Crawlee 存储/日志/浏览器适配并返回重导出的 crawlee 模块（附加 proxyUrls）
 *
 * 代理用法（crawlee 3.17 无全局代理注入，需显式传入 crawler）:
 *   const { CheerioCrawler, ProxyConfiguration, proxyUrls } = await setupCrawlee();
 *   const crawler = new CheerioCrawler({
 *     proxyConfiguration: new ProxyConfiguration({ proxyUrls }),
 *     ...
 *   });
 *
 * 调用一次后模块级缓存；重复调用返回同一命名空间。
 */
export async function setupCrawlee() {
  if (!_setupPromise) {
    _setupPromise = (async () => {
      // 浏览器探测必须在 crawlee 模块加载前设置 env（Configuration 单例惰性读取）
      if (!process.env?.CRAWLEE_CHROME_EXECUTABLE_PATH) {
        const chrome = detectChromeExecutablePath();
        if (chrome) process.env.CRAWLEE_CHROME_EXECUTABLE_PATH = chrome;
      }
      const crawlee = await import('crawlee');
      crawlee.Configuration.useStorageClient(new TradeStorageClient());
      crawlee.log.setOptions({ logger: TradeLogger });
      // ESM 命名空间不可扩展，返回包装对象并附加 proxyUrls
      return { ...crawlee, proxyUrls: readProxyUrls() };
    })();
  }
  return _setupPromise;
}
