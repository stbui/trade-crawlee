/**
 * ActorKit — 自托管 Actor 运行时 SDK
 * stdout/stdin 行协议与宿主进程通信
 *
 * 对标 Apify JS SDK，覆盖：
 *   - 生命周期: init / exit / fail / main
 *   - 存储: pushData / getValue / setValue / useState
 *   - 爬取: RequestQueue / BasicCrawler / fetch 包装
 *   - 事件: on / off / log
 */

let _initialized = false;
let _exited = false;
let _pendingRequests = new Map();
let _requestSeq = 0;
let _eventHandlers = {};
let _stdinInitialized = false;

/** fetch 包装配置 */
let _fetchConfig = {
  headers: {},
  baseHeaders: {},
  override: false,
};

/** 运行上下文（从环境变量读取） */
const _ctx = {
  runId: typeof process !== 'undefined' ? process.env?.ACTOR_RUN_ID || '' : '',
  datasetId: typeof process !== 'undefined' ? process.env?.ACTOR_DATASET_ID || '' : '',
  kvStoreId: typeof process !== 'undefined' ? process.env?.ACTOR_DEFAULT_KV_STORE_ID || '' : '',
  requestQueueId: typeof process !== 'undefined' ? process.env?.ACTOR_DEFAULT_REQUEST_QUEUE_ID || '' : '',
};

/** useState 缓存 */
let _stateCache = {};

/** 内部：更新持久化状态 */
async function _updateState(name, value) {
  _stateCache[name] = value;
  const storeId = resolveStoreId();
  if (!storeId) return;
  await sendRequest('setValue', {
    storeId, key: `state:${name}`,
    value: JSON.stringify(value), contentType: 'json',
  });
}

function readInput() {
  try {
    const raw = typeof process !== 'undefined' && process.env?.ACTOR_INPUT;
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const _input = readInput();

function nextReqId() {
  return 'r' + (++_requestSeq) + '_' + Date.now().toString(36);
}

function sendRequest(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextReqId();
    _pendingRequests.set(id, { resolve, reject });
    const req = JSON.stringify({ id, method, params });
    console.log('__REQ__' + req);
    const timer = setTimeout(() => {
      if (_pendingRequests.has(id)) {
        _pendingRequests.delete(id);
        resolve(null);
      }
    }, 30000);
    _pendingRequests.get(id).timer = timer;
  });
}

function ensureStdinListener() {
  if (_stdinInitialized) return;
  _stdinInitialized = true;
  if (typeof process === 'undefined' || !process.stdin) return;
  process.stdin.setEncoding('utf-8');
  let buffer = '';
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const msg = JSON.parse(trimmed);
        if (msg.type === 'response' && msg.id && _pendingRequests.has(msg.id)) {
          const entry = _pendingRequests.get(msg.id);
          _pendingRequests.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) entry.reject(new Error(String(msg.error)));
          else entry.resolve(msg.result !== undefined ? msg.result : null);
        } else if (msg.type === 'event' && msg.event) {
          const handlers = _eventHandlers[msg.event] || [];
          for (const handler of handlers) {
            try { handler(msg.data || {}); } catch (e) {
              console.log('[error]', '[ActorKit] 事件异常:', String(e));
            }
          }
        }
      } catch {}
    }
  });
  process.stdin.on('end', () => {});
}

/** 拼接 storeId */
function resolveStoreId(storeId) {
  return storeId || _ctx.kvStoreId || '';
}

/** 拼接 queueId */
function resolveQueueId(queueId) {
  return queueId || _ctx.requestQueueId || '';
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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
    return sendRequest('addRequest', {
      queueId: this._queueId,
      url: spec.url,
      uniqueKey: spec.uniqueKey || spec.url,
      method: spec.method || 'GET',
      headers: spec.headers || {},
      payload: spec.payload || '',
      priority: spec.priority || 0,
      maxRetries: spec.maxRetries ?? 3,
    });
  }

  async addRequests(requests) {
    for (const r of requests) {
      await this.addRequest(r);
    }
  }

  async fetchNextRequest() {
    return sendRequest('fetchNextRequest', { queueId: this._queueId });
  }

  async markRequestHandled(request) {
    if (!request || !request.id) return false;
    return sendRequest('markRequestHandled', {
      queueId: this._queueId,
      itemId: request.id,
    });
  }

  async reclaimRequest(request) {
    if (!request || !request.id) return false;
    return sendRequest('reclaimRequest', {
      queueId: this._queueId,
      itemId: request.id,
    });
  }

  async getHead() {
    return sendRequest('getQueueHead', { queueId: this._queueId });
  }

  async getInfo() {
    return sendRequest('getQueueInfo', { queueId: this._queueId });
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
    ensureStdinListener();
    console.log('[log]', '[ActorKit] 初始化完成');
  },

  exit: async (exitCode = 0) => {
    if (_exited) return;
    _exited = true;
    console.log('[log]', '[ActorKit] 正常退出');
    if (typeof process !== 'undefined') {
      process.exit(exitCode);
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
      await ActorKit.exit();
      return result;
    } catch (err) {
      await ActorKit.fail(err);
      throw err;
    }
  },

  pushData: async (data) => {
    if (data == null) return;
    const payload = typeof data === 'object' ? data : { value: data };
    console.log('__DATA__' + JSON.stringify(payload));
  },

  getValue: async (key, options = {}) => {
    const storeId = resolveStoreId(options.storeId);
    if (!storeId) return null;
    return sendRequest('getValue', { storeId, key });
  },

  setValue: async (key, value, options = {}) => {
    const storeId = resolveStoreId(options.storeId);
    if (!storeId) return false;
    return sendRequest('setValue', {
      storeId, key, value,
      contentType: options.contentType || 'json',
    });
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
    const queueId = options.queueId || `run_${_ctx.runId}_${name}`;
    await sendRequest('openRequestQueue', {
      queueId, name, actorId: _ctx.runId,
    });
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