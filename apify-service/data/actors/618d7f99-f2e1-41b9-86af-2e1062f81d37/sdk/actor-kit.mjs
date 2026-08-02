/**
 * ActorKit — 自托管 Actor 运行时 SDK
 * HTTP API 方式与宿主进程通信
 *
 * 对标 Apify JS SDK，覆盖：
 *   - 生命周期: init / exit / fail / main
 *   - 存储: pushData / getValue / setValue / useState
 *   - 爬取: RequestQueue / BasicCrawler / fetch 包装
 *   - 事件: on / off / log
 */

let _initialized = false;
let _exited = false;
let _eventHandlers = {};
let _fetchConfig = {
  headers: {},
  baseHeaders: {},
  override: false,
};

/** 运行上下文（从环境变量读取） */
const _ctx = {
  runId: typeof process !== 'undefined' ? process.env?.ACTOR_RUN_ID || '' : '',
  actorId: typeof process !== 'undefined' ? process.env?.ACTOR_ACTOR_ID || '' : '',
  datasetId: typeof process !== 'undefined' ? process.env?.ACTOR_DATASET_ID || '' : '',
  kvStoreId: typeof process !== 'undefined' ? process.env?.ACTOR_DEFAULT_KV_STORE_ID || '' : '',
  requestQueueId: typeof process !== 'undefined' ? process.env?.ACTOR_DEFAULT_REQUEST_QUEUE_ID || '' : '',
};

/** HTTP 客户端配置 */
const _httpBaseUrl = (typeof process !== 'undefined' ? process.env?.ACTOR_API_BASE_URL : null) || 'http://127.0.0.1:3002';
const _httpToken = typeof process !== 'undefined' ? process.env?.ACTOR_API_TOKEN || '' : '';
const _httpTimeout = 30000;

/** useState 缓存 */
let _stateCache = {};

function readInput() {
  try {
    const raw = typeof process !== 'undefined' && process.env?.ACTOR_INPUT;
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const _input = readInput();

/**
 * 解析 KV store id：
 *   1. 显式传入的 storeId 优先
 *   2. 有 ACTOR_ACTOR_ID 时 → actor 级持久 store（kv_actor_<id>，跨运行保持，useState 依赖此语义）
 *   3. 回退 run 级 store（kv_run_<runId>，随 run 级联清理）— 兼容无 ACTOR_ACTOR_ID 的旧运行
 */
function resolveStoreId(storeId) {
  if (storeId) return storeId;
  if (_ctx.actorId) return `kv_actor_${_ctx.actorId}`;
  return _ctx.kvStoreId || '';
}

/** 拼接 queueId */
function resolveQueueId(queueId) {
  return queueId || _ctx.requestQueueId || '';
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ================================================================
// HTTP API 客户端
// ================================================================

/**
 * 内部 HTTP 请求辅助函数
 * 自动注入 Authorization header，解包 { error_code, data } 响应格式
 * 永不抛异常，失败时返回 null
 */
async function _apiCall(method, path, body = null) {
  const base = _httpBaseUrl.replace(/\/+$/, '');
  const url = `${base}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (_httpToken) headers['Authorization'] = `Bearer ${_httpToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), _httpTimeout);

  try {
    const opts = { method, headers, signal: controller.signal };
    if (body !== null) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    clearTimeout(timer);

    const text = await res.text();
    if (!text) return null;

    const json = JSON.parse(text);
    // 解包全局 ResponseInterceptor 的 { error_code: 0, data: T } 格式
    if (json && typeof json === 'object' && 'error_code' in json) {
      if (json.error_code !== 0) {
        console.log('[error]', '[ActorKit] API 错误:', json.msg || '未知错误');
        return null;
      }
      return json.data !== undefined ? json.data : null;
    }
    return json;
  } catch (err) {
    if (err && typeof err === 'object' && err.name === 'AbortError') {
      console.log('[error]', '[ActorKit] 请求超时:', method, path);
    } else {
      console.log('[error]', '[ActorKit] 请求失败:', err?.message || String(err));
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 内部：更新持久化状态 */
async function _updateState(name, value) {
  _stateCache[name] = value;
  const storeId = resolveStoreId();
  if (!storeId) return;
  await _apiCall('POST', '/api/kv-stores', {
    storeId,
    storeName: 'kv',
    key: `state:${name}`,
    value: JSON.stringify(value),
    contentType: 'json',
  });
}

// ================================================================
// RequestQueue 类
// ================================================================

class RequestQueue {
  constructor(queueId, name) {
    this._queueId = queueId;
    this._name = name;
  }

  get id() { return this._queueId; }
  get name() { return this._name; }

  async addRequest(spec) {
    return _apiCall('POST', `/api/request-queues/${this._queueId}`, {
      url: spec.url,
      uniqueKey: spec.uniqueKey || spec.url,
      method: spec.method || 'GET',
      headers: spec.headers || {},
      payload: spec.payload || '',
      priority: spec.priority || 0,
      maxRetries: spec.maxRetries ?? 3,
    });
  }

  /**
   * 批量入队（优先走宿主批量端点，单次往返；旧宿主无端点时回退逐条）
   * @returns {Promise<{ added: { id: string; uniqueKey: string }[], duplicated: { uniqueKey: string; url: string }[] }>}
   */
  async addRequests(requests) {
    const list = requests || [];
    if (list.length === 0) return { added: [], duplicated: [] };
    if (list.length === 1) {
      const one = await this.addRequest(list[0]);
      return one
        ? { added: [one], duplicated: [] }
        : { added: [], duplicated: [{ uniqueKey: list[0].uniqueKey || list[0].url, url: list[0].url }] };
    }

    const d = await _apiCall('POST', `/api/request-queues/${this._queueId}/batch`, {
      requests: list.map((r) => ({
        url: r.url,
        uniqueKey: r.uniqueKey || r.url,
        method: r.method || 'GET',
        headers: r.headers || {},
        payload: r.payload || '',
        priority: r.priority || 0,
        maxRetries: r.maxRetries ?? 3,
      })),
    });
    if (d && Array.isArray(d.added)) return d;

    // 回退：逐条（_apiCall 永不抛异常，失败返回 null 走到这里）
    const added = [];
    const duplicated = [];
    for (const r of list) {
      const one = await this.addRequest(r);
      if (one) added.push(one);
      else duplicated.push({ uniqueKey: r.uniqueKey || r.url, url: r.url });
    }
    return { added, duplicated };
  }

  async fetchNextRequest() {
    return _apiCall('POST', `/api/request-queues/${this._queueId}/fetch-next`);
  }

  async markRequestHandled(request) {
    if (!request || !request.id) return false;
    await _apiCall('POST', `/api/request-queues/${this._queueId}/items/${request.id}/mark-handled`);
    return true;
  }

  async reclaimRequest(request) {
    if (!request || !request.id) return false;
    await _apiCall('POST', `/api/request-queues/${this._queueId}/items/${request.id}/reclaim`);
    return true;
  }

  async getHead() {
    return _apiCall('GET', `/api/request-queues/${this._queueId}/head`);
  }

  async getInfo() {
    return _apiCall('GET', `/api/request-queues/${this._queueId}/info`);
  }
}

// ================================================================
// BasicCrawler 类
// ================================================================

class BasicCrawler {
  constructor(options = {}) {
    this.maxConcurrency = options.maxConcurrency || 5;
    this.maxRetries = options.maxRetries || 3;
    this.handlePageFunction = options.handlePageFunction || (async () => {});
    this.handleFailedRequestFunction = options.handleFailedRequestFunction || (async ({ request, error }) => {
      ActorKit.log.error(`请求处理失败: ${request.url} - ${error?.message || ''}`);
    });
    this._requestQueue = options.requestQueue || null;
    this._running = false;
    this._stats = { processed: 0, failed: 0, total: 0 };
  }

  async run(options = {}) {
    const queue = options.requestQueue || this._requestQueue;
    if (!queue) {
      throw new Error('[ActorKit.BasicCrawler] 未指定 requestQueue');
    }
    if (!(queue instanceof RequestQueue)) {
      throw new Error('[ActorKit.BasicCrawler] requestQueue 必须是 RequestQueue 实例');
    }

    this._running = true;
    let active = 0;
    ActorKit.log.info(`爬虫启动: maxConcurrency=${this.maxConcurrency}, maxRetries=${this.maxRetries}`);

    // 持续取请求，直到队列为空且无活跃任务
    while (this._running) {
      if (active >= this.maxConcurrency) {
        await sleep(200);
        continue;
      }

      const request = await queue.fetchNextRequest();
      if (!request) {
        if (active === 0) break; // 队列空且无活跃 → 结束
        await sleep(500);
        continue;
      }

      active++;
      this._stats.total++;
      this._processRequest(queue, request).finally(() => { active--; });
    }

    this._running = false;
    ActorKit.log.info(`爬虫完成: 处理=${this._stats.processed}, 失败=${this._stats.failed}, 总计=${this._stats.total}`);
    return { ...this._stats };
  }

  async _processRequest(queue, request) {
    try {
      await this.handlePageFunction({ request, crawler: this });
      await queue.markRequestHandled(request);
      this._stats.processed++;
    } catch (err) {
      const recovered = await queue.reclaimRequest(request);
      if (!recovered) {
        this._stats.failed++;
        try {
          await this.handleFailedRequestFunction({ request, error: err });
        } catch {}
      }
    }
  }

  stop() {
    this._running = false;
  }

  getStats() {
    return { ...this._stats };
  }
}

// ================================================================
// ActorKit 导出
// ================================================================

export const ActorKit = {
  getInput: () => ({ ..._input }),

  /** 获取当前运行时上下文 */
  getContext: () => ({ ..._ctx }),

  init: async () => {
    if (_initialized) return;
    _initialized = true;
    console.log('[log]', '[ActorKit] 初始化完成');
  },

  /**
   * 结束执行
   * @param {Object|number} [output] — 传入对象时作为运行输出回传宿主；传入数字作为退出码
   */
  exit: async (output = 0) => {
    if (_exited) return;
    _exited = true;
    if (typeof output === 'object' && output !== null) {
      console.log('[log]', '[ActorKit] 输出结果:', JSON.stringify(output));
      if (_ctx.runId) {
        await _apiCall('POST', `/api/runs/${_ctx.runId}/output`, { output });
      }
    } else {
      console.log('[log]', '[ActorKit] 正常退出');
    }
    const code = typeof output === 'number' ? output : 0;
    if (typeof process !== 'undefined') {
      process.exit(code);
    }
  },

  fail: async (error) => {
    if (_exited) return;
    _exited = true;
    const msg = error instanceof Error ? error.message : String(error);
    console.log('__ERROR__' + msg);
    if (typeof process !== 'undefined') {
      process.exit(1);
    }
  },

  main: async (callback) => {
    await ActorKit.init();
    try {
      const result = await callback();
      // 回调返回对象 → 作为运行输出回传宿主；返回数字 → 退出码；undefined → 退出 0
      await ActorKit.exit(result ?? 0);
      return result;
    } catch (err) {
      await ActorKit.fail(err);
      throw err;
    }
  },

  /**
   * 推送数据到 Dataset
   * @returns {Promise<boolean>} 是否成功入库（失败时已输出 error 日志，调用方据此修正计数）
   */
  pushData: async (data) => {
    if (data == null) return false;
    const datasetId = _ctx.datasetId;
    if (!datasetId) {
      console.log('[error]', '[ActorKit] ACTOR_DATASET_ID 未设置，数据无法推送');
      return false;
    }
    const payload = typeof data === 'object' ? data : { value: data };
    const ok = await _apiCall('POST', `/api/datasets/${datasetId}/items`, {
      data: payload,
      runId: _ctx.runId,
    });
    if (!ok) {
      console.log('[error]', '[ActorKit] pushData 失败，数据未入库');
    }
    return !!ok;
  },

  getValue: async (key, options = {}) => {
    const storeId = resolveStoreId(options.storeId);
    if (!storeId) return null;
    const result = await _apiCall('GET', `/api/kv-stores/${storeId}?key=${encodeURIComponent(key)}`);
    return result ? result.value : null;
  },

  setValue: async (key, value, options = {}) => {
    const storeId = resolveStoreId(options.storeId);
    if (!storeId) return false;
    await _apiCall('POST', '/api/kv-stores', {
      storeId,
      storeName: 'kv',
      key,
      value: String(value ?? ''),
      contentType: options.contentType || 'json',
    });
    return true;
  },

  /**
   * 持久化状态（跨运行实例保持）
   * @param {string} name — 状态名
   * @param {*} defaultValue — 首次运行时的默认值
   * @returns {Promise<{ value: *, update: Function }>}
   */
  useState: async (name, defaultValue) => {
    if (_stateCache[name] !== undefined) {
      return { value: _stateCache[name], update: (v) => _updateState(name, v) };
    }
    const raw = await ActorKit.getValue(`state:${name}`, {});
    let value;
    if (raw !== null && raw !== undefined) {
      try { value = JSON.parse(raw); } catch { value = raw; }
    } else {
      value = defaultValue;
    }
    _stateCache[name] = value;
    return { value, update: (v) => _updateState(name, v) };
  },

  on: (event, handler) => {
    if (!_eventHandlers[event]) _eventHandlers[event] = [];
    _eventHandlers[event].push(handler);
  },

  off: (event, handler) => {
    if (!_eventHandlers[event]) return;
    _eventHandlers[event] = _eventHandlers[event].filter(h => h !== handler);
  },

  /**
   * 配置全局 fetch 默认 headers
   */
  configureFetch: (options = {}) => {
    if (options.headers) {
      _fetchConfig.headers = { ..._fetchConfig.headers, ...options.headers };
    }
    if (options.baseHeaders) {
      _fetchConfig.baseHeaders = { ..._fetchConfig.baseHeaders, ...options.baseHeaders };
    }
    if (options.override !== undefined) {
      _fetchConfig.override = !!options.override;
    }
  },

  /**
   * 包装后的 fetch，自动注入全局 headers
   */
  fetch: async (url, options = {}) => {
    const globalHeaders = {};
    const allHeaders = { ..._fetchConfig.baseHeaders, ..._fetchConfig.headers };
    for (const [key, value] of Object.entries(allHeaders)) {
      globalHeaders[key] = typeof value === 'function' ? value() : value;
    }

    const mergedHeaders = { ...globalHeaders };
    if (options.headers && !_fetchConfig.override) {
      for (const [key, value] of Object.entries(options.headers)) {
        mergedHeaders[key] = value;
      }
    } else if (options.headers && _fetchConfig.override) {
      const requestHeaders = { ...options.headers };
      for (const [key, value] of Object.entries(mergedHeaders)) {
        requestHeaders[key] = value;
      }
      Object.assign(mergedHeaders, requestHeaders);
    }

    return fetch(url, { ...options, headers: mergedHeaders });
  },

  /**
   * 打开（或创建）一个请求队列
   * @param {string} [name='default']
   * @param {Object} [options]
   * @param {string} [options.queueId] — 指定队列 ID
   * @returns {Promise<RequestQueue>}
   */
  openRequestQueue: async (name = 'default', options = {}) => {
    // 默认队列复用宿主创建的 per-run 队列（queue_run_<runId>），命名队列为 queue_run_<runId>_<name>
    const queueId = options.queueId || (
      name === 'default'
        ? (_ctx.requestQueueId || `queue_run_${_ctx.runId}`)
        : `queue_run_${_ctx.runId}_${name}`
    );
    await _apiCall('POST', '/api/request-queues', { name, queueId });
    return new RequestQueue(queueId, name);
  },

  /**
   * 创建 BasicCrawler 实例
   * @param {Object} options
   * @param {number} [options.maxConcurrency=5]
   * @param {number} [options.maxRetries=3]
   * @param {Function} options.handlePageFunction
   * @param {Function} [options.handleFailedRequestFunction]
   * @param {RequestQueue} [options.requestQueue]
   * @returns {BasicCrawler}
   */
  BasicCrawler: function BasicCrawlerFactory(options = {}) { return new BasicCrawler(options); },

  /** RequestQueue 类引用 */
  RequestQueue,

  log: {
    _fmt(msg, args) {
      if (!args || args.length === 0) return msg;
      let i = 0;
      return msg.replace(/%[sdj]/g, (spec) => {
        const val = args[i++];
        if (val === undefined) return '';
        if (spec === '%j') return JSON.stringify(val);
        return String(val);
      });
    },
    info: (msg, ...args) => console.log('[log]', ActorKit.log._fmt(msg, args)),
    warn: (msg, ...args) => console.log('[warn]', ActorKit.log._fmt(msg, args)),
    error: (msg, ...args) => console.log('[error]', ActorKit.log._fmt(msg, args)),
    debug: (msg, ...args) => console.log('[debug]', ActorKit.log._fmt(msg, args)),
  },
};

export default ActorKit;
