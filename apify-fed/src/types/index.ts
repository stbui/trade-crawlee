/**
 * Apify 平台 — 前端类型定义
 */

export interface Actor {
  id: string;
  name: string;
  description: string;
  tags: string[];
  category: string;
  icon: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: string;
  runConfig: { timeoutSec: number; maxRetries: number; retryIntervalMs: number; maxConcurrency: number; memoryLimitMb: number };
  sourceType: string;
  sourceCode: string;
  httpTemplate: Record<string, unknown>;
  status: string;
  version: number;
  defaultDatasetId: string;
  defaultKvStoreId: string;
  defaultRequestQueueId: string;
  isPublic: boolean;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  createdBy: string;
  createdAt: string;
  modifiedAt: string;
  envVars?: { name: string; value: string; isSecret: boolean }[];
  nodeVersion?: string;
  changeNote?: string;
}

/** 解析任务（多解析规则集）— 与后端 parseTasks 对齐 */
export interface ParseTask {
  id: string;
  name: string;
  description?: string;
  enabled?: boolean;
  /** URL 正则过滤（可选） */
  urlPattern?: string;
  /** 菜单分类前缀过滤（可选） */
  categoryPatterns?: string[];
  rules: unknown[];
}

/** 爬虫（整站采集独立实体）— 与后端 /v2/crawlers 响应对齐 */
export interface Crawler {
  id: string;
  name: string;
  description: string;
  startUrls: string[];
  allowedDomains: string[];
  sitemapUrl: string;
  respectRobots: boolean;
  perHostDelayMs: number;
  maxConcurrency: number;
  maxPagesPerRun: number;
  refreshIntervalDays: number;
  timeoutSec: number;
  retry: { maxRetries: number; statusCodes: number[] };
  snapshot: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
  parseRules: unknown[];
  parseTasks: ParseTask[];
  categoryRules: unknown[];
  proxyUrls: string[];
  /** 浏览器渲染配置（命中 urlPatterns 正则的 URL 走 Playwright 渲染快照） */
  browserConfig: { urlPatterns: string[] } | null;
  /** 政务模板溯源（tender 等场景 id），垂直领域分组依据 */
  templateId?: string;
  /** 地区（招投标垂直按地区回填，如 永州市） */
  region?: string;
  status: string;
  defaultDatasetId: string;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface Run {
  id: string;
  actorId: string;
  crawlerId?: string;
  actorName?: string;
  actorIcon?: string;
  runNumber: number;
  status: string;
  statusMessage?: string;
  triggerType: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  /** 运行秒数 */
  runTimeSecs?: number;
  /** 内存 MB */
  memoryMb?: number;
  /** 关联用户 ID */
  userId?: string;
  error: string;
  /** 官方字段：默认数据集 ID */
  defaultDatasetId: string;
  /** 官方字段：默认 KV Store ID */
  defaultKeyValueStoreId?: string;
  /** 官方字段：默认 Request Queue ID */
  defaultRequestQueueId?: string;
  /** 运行关联存储信息（GET /v2/actor-runs/:id 附带返回） */
  storage?: {
    datasetItemCount: number;
    datasetStorageBytes: number;
    datasetReads: number;
    datasetWrites: number;
    datasetCreatedAt: string;
    kvStoreKeyCount: number;
    kvStoreKeys: Array<{ key: string; contentType: string }>;
    requestQueuePending: number;
    requestQueueHandled: number;
    requestQueueFailed: number;
    requestQueueTotal: number;
  };
  itemsCount: number;
  requestsCount: number;
  retryCount: number;
  configSnapshot: Record<string, unknown>;
  createdAt: string;
  usageUsd?: number;
  buildNumber?: string;
  origin?: string;
  options?: Record<string, unknown>;
  buildTag?: string;
  pricingInfo?: {
    pricingPerEvent?: {
      actorChargeEvents?: Record<string, RunChargeEvent>;
    };
  };
  chargedEventCounts?: Record<string, number>;
  containerUrl?: string;
  buildId?: string;
  exitCode?: number;
  userAgent?: string;
  cpuAvgUsage?: number;
  cpuMaxUsage?: number;
  memAvgBytes?: number;
  memMaxBytes?: number;
  netRxBytes?: number;
  netTxBytes?: number;
  computeUnits?: number;
  restartCount?: number;
  platformBillingModel?: string;
}

export interface Dataset {
  id: string;
  name: string;
  actorId: string;
  description: string;
  itemCount: number;
  cleanItemCount?: number;
  cleaned: boolean;
  createdAt: string;
  modifiedAt: string;
  accessedAt?: string;
  actId?: string;
  actRunId?: string;
  username?: string;
  stats?: {
    readCount: number;
    writeCount: number;
    storageBytes: number;
  };
}

export interface DatasetItem {
  id: string;
  datasetId: string;
  data: Record<string, unknown>;
  index: number;
  createdAt: string;
}

export interface KvStoreGroup {
  id: string;
  name: string;
  keys: string[];
}

export interface RequestQueueItem {
  id: string;
  queueId: string;
  queueName: string;
  url: string;
  uniqueKey: string;
  status: string;
  retryCount: number;
  priority: number;
  createdAt: string;
}

export interface Proxy {
  id: string;
  name: string;
  type: string;
  protocol: string;
  host: string;
  port: number;
  username: string;
  country: string;
  status: string;
  latencyMs: number;
  successRate: number;
  usageCount: number;
  maxConnections: number;
  createdAt: string;
  modifiedAt: string;
}

/** 调度执行动作（对齐 Apify API） */
export interface ScheduleAction {
  type: 'RUN_ACTOR' | 'RUN_ACTOR_TASK' | 'RUN_CRAWLER';
  actorId?: string;
  actorTaskId?: string;
  crawlerId?: string;
  input?: Record<string, unknown>;
  options?: {
    build?: string;
    timeoutSecs?: number;
    memoryMbytes?: number;
  };
}

export interface Schedule {
  id: string;
  name: string;
  description: string;
  cronExpression: string;
  timezone: string;
  isEnabled: boolean;
  isExclusive: boolean;
  actions: ScheduleAction[];
  actorId?: string;
  lastRunAt: string;
  nextRunAt: string;
  createdAt: string;
  modifiedAt: string;
}

export interface Webhook {
  id: string;
  name: string;
  actorId: string;
  eventTypes: string[];
  requestUrl: string;
  requestMethod?: string;
  payloadTemplate?: string;
  isEnabled: boolean;
  lastDispatch?: string;
  stats?: { dispatches: number };
  createdAt: string;
  modifiedAt: string;
}

export interface Task {
  id: string;
  actorId: string;
  name: string;
  description: string;
  input: Record<string, unknown>;
  scheduleId: string;
  isPublic: boolean;
  createdBy: string;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  actorName?: string;
  actorIcon?: string;
  createdAt: string;
  modifiedAt: string;
}

export interface Build {
  id: string; actorId: string; version: number; buildTag: string;
  status: string; sourceType: string; error?: string;
  startedAt: string; finishedAt: string; createdAt: string;
}

export interface ApifyStats {
  totalActors: number; activeActors: number; pausedActors: number;
  totalRuns: number; todayRuns: number; succeededRuns: number;
  failedRuns: number; runningRuns: number;
  successRate: number; avgDurationMs: number;
  totalDatasets: number; totalDatasetItems: number;
  totalKvStores: number; totalRequestQueues: number; pendingRequests: number;
  totalProxies: number; activeProxies: number;
  totalSchedules: number; activeSchedules: number;
  totalWebhooks: number; schedulerRunning: boolean;
}

/** Actor 计费事件（pricingInfo.pricingPerEvent.actorChargeEvents 的值） */
export interface RunChargeEvent {
  eventTitle: string;
  eventDescription?: string;
  eventPriceUsd?: number;
  isPrimaryEvent?: boolean;
  isOneTimeEvent?: boolean;
}

export interface Issue {
  id: string; actorId: string; title: string;
  status: 'open' | 'resolved' | 'closed';
  severity: 'critical' | 'high' | 'medium' | 'low';
  reporter: string; description: string;
  createdAt: string; updatedAt: string;
}

export interface Review {
  id: string; actorId: string; author: string;
  rating: number; text: string; helpfulCount: number;
  createdAt: string; updatedAt: string;
}
