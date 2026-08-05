/**
 * Apify API v2 兼容层工具
 *
 * 分页响应头 / idOrName 解析 / 状态映射 / 日期字段转换
 */
import { Response } from 'express';

/** 无 limit 限制时分页头返回的哨兵值（官方 API 约定） */
export const PAGINATION_LIMIT_INFINITY = 999999999999;

/** 设置 dataset items 分页响应头（apify-client 从这些头解析 total/offset/limit/desc/count） */
export function setPaginationHeaders(
  res: Response,
  opts: {
    total: number;
    offset: number;
    limit: number | null; // null → 哨兵值
    count: number;
    desc?: boolean;
  },
): void {
  const { total, offset, count, desc = false } = opts;
  const limit = opts.limit ?? PAGINATION_LIMIT_INFINITY;
  res.set({
    'x-apify-pagination-total': String(total),
    'x-apify-pagination-offset': String(offset),
    'x-apify-pagination-limit': String(limit),
    'x-apify-pagination-desc': String(desc),
    'x-apify-pagination-count': String(count),
  });
}

/** 把 `~` 还原为 `/`（官方约定 id 中的 `/` 用 `~` 转义） */
export function decodeIdOrName(idOrName: string): string {
  return idOrName.replace(/~/g, '/');
}

/**
 * KV record key 转义（官方 SDK 只允许 key 含 a-zA-Z0-9!-_.'()，
 * 旧 ActorKit 状态 key 含冒号如 `state:crawled:urls` —— 转义后存储/读取，旧数据零迁移）
 * 规则：`~` → `~7e`，`:` → `~3a`（双向可逆）
 */
export function encodeRecordKey(key: string): string {
  return key.replace(/~/g, '~7e').replace(/:/g, '~3a');
}

export function decodeRecordKey(key: string): string {
  return key.replace(/~3a/g, ':').replace(/~7e/g, '~');
}

/** Run 状态小写 → 官方 API 大写枚举 */
export function mapRunStatus(status: string): string {
  const map: Record<string, string> = {
    pending: 'READY',
    running: 'RUNNING',
    succeeded: 'SUCCEEDED',
    failed: 'FAILED',
    timeout: 'TIMED-OUT',
    aborted: 'ABORTED',
  };
  return map[status] ?? status.toUpperCase();
}

/** 官方 API 大写 → 内部小写 */
export function unmapRunStatus(status: string): string {
  const map: Record<string, string> = {
    READY: 'pending',
    RUNNING: 'running',
    SUCCEEDED: 'succeeded',
    FAILED: 'failed',
    'TIMED-OUT': 'timeout',
    ABORTED: 'aborted',
    TIMED_OUT: 'timeout',
  };
  return map[status.toUpperCase()] ?? status.toLowerCase();
}

/** ISO 字符串 → Date（apify-client parseDateFields 接受 Date 或 ISO 字符串） */
export function toDateOrNull(iso: string | undefined | null): string | null {
  return iso ? iso : null;
}

/** 内部 RunResult → 官方 ActorRun 形状（chargingManager 依赖 pricingInfo/chargedEventCounts/options.maxTotalChargeUsd） */
export function mapToActorRun(run: any): Record<string, unknown> {
  return {
    id: run.id,
    actorId: run.actorId,
    crawlerId: run.crawlerId ?? null,
    actorName: run.actorName ?? null,
    actorIcon: run.actorIcon ?? null,
    // 官方 ActorRun 字段名（getStreamedLog 等依赖 actId）
    actId: run.actorId || run.crawlerId || '',
    actorTaskId: null,
    status: mapRunStatus(run.status),
    statusMessage: run.statusMessage ?? null,
    buildId: null,
    buildNumber: null,
    startedAt: toDateOrNull(run.startedAt),
    finishedAt: toDateOrNull(run.finishedAt),
    runNumber: run.runNumber ?? 0,
    triggerType: (run.triggerType ?? 'MANUAL').toUpperCase(),
    origin: (run.triggerType ?? 'MANUAL').toUpperCase(),
    exitCode: run.status === 'succeeded' ? 0 : run.status === 'failed' || run.status === 'timeout' ? 1 : null,
    mode: 'DEVELOPMENT',
    defaultKeyValueStoreId: run.kvStoreId || null,
    defaultDatasetId: run.datasetId || null,
    defaultRequestQueueId: run.requestQueueId || null,
    input: run.input ?? null,
    output: run.output ?? null,
    itemsCount: run.itemsCount ?? 0,
    requestsCount: run.requestsCount ?? 0,
    retryCount: run.retryCount ?? 0,
    durationSecs: Math.round((run.durationMs ?? 0) / 1000),
    durationMs: run.durationMs ?? 0,
    runTimeSecs: Math.round((run.runTimeSecs ?? 0)),
    memoryBytes: (run.memoryMb ?? 0) * 1024 * 1024,
    options: { maxTotalChargeUsd: 0 },
    pricingInfo: null,
    chargedEventCounts: {},
    usageTotalUsd: 0,
    usageUsd: 0,
    stats: {
      inputBytes: 0,
      outputBytes: 0,
      computeUnits: 0,
      memAvgBytes: 0,
      memMaxBytes: 0,
      memCurrentBytes: 0,
      cpuAvgUsage: 0,
      cpuMaxUsage: 0,
      netInBytes: 0,
      netOutBytes: 0,
      durationSecs: Math.round((run.durationMs ?? 0) / 1000),
    },
    createdAt: toDateOrNull(run.createdAt),
  };
}
