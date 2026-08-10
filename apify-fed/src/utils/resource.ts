/**
 * API 接口集中管理 — 全站 /v2 端点唯一来源
 *
 * 约定：
 * - 端点路径统一在此定义，页面禁止裸写 '/v2/...' 字符串
 * - 函数式端点封装路径参数（含 encodeURIComponent）；查询参数由调用方拼接
 *   （下载/直链类需要 ?token=，SSE 需要 ?token=，均保持调用方拼）
 * - Refine 资源名（actors/tasks/billing 等，经 data-provider 转换）不在此列
 */

/** 构建查询字符串（null/undefined 跳过） */
export function buildQuery(params?: Record<string, string | number | boolean | null | undefined>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  // ─────────── 认证 / 用户 ───────────
  login: '/v2/users/login',
  register: '/v2/users/register',
  me: '/v2/users/me',

  // ─────────── Actors ───────────
  acts: '/v2/acts',
  act: (id: string) => `/v2/acts/${id}`,
  actRuns: (id: string) => `/v2/acts/${id}/runs`,
  actBuilds: (id: string) => `/v2/acts/${id}/builds`,
  actVersions: (id: string) => `/v2/acts/${id}/versions`,
  actVersion: (id: string, version: string | number) => `/v2/acts/${id}/versions/${version}`,
  actIssues: (id: string) => `/v2/acts/${id}/issues`,
  actSchedules: (id: string) => `/v2/acts/${id}/schedules`,
  actSourceFiles: (id: string) => `/v2/acts/${id}/source-files`,
  actorTemplates: '/v2/actor-templates',

  // ─────────── 政务平台（场景模板 / 建站 / 质检）───────────
  govTemplates: '/v2/gov/templates',
  govInstantiate: (id: string) => `/v2/gov/templates/${id}/instantiate`,
  govSiteReports: (id: string) => `/v2/gov/sites/${id}/reports`,
  govSitesOverview: '/v2/gov/sites/overview',
  govSiteStorageStats: (id: string) => `/v2/gov/sites/${id}/storage-stats`,
  govSiteCleanup: (id: string) => `/v2/gov/sites/${id}/cleanup`,

  // ─────────── 招投标垂直（台账 / 项目时间线 / 导出）───────────
  tenderItems: '/v2/gov/tenders/items',
  tenderProject: (no: string) => `/v2/gov/tenders/projects/${encodeURIComponent(no)}`,
  tenderUpdateProject: (itemId: string) => `/v2/gov/tenders/items/${itemId}/project`,
  tenderExport: '/v2/gov/tenders/export.xlsx',

  // ─────────── 爬虫（整站采集）───────────
  crawlers: '/v2/crawlers',
  crawler: (id: string) => `/v2/crawlers/${id}`,
  crawlerRuns: (id: string) => `/v2/crawlers/${id}/runs`,
  crawlerStats: (id: string) => `/v2/crawlers/${id}/stats`,
  crawlerUrls: (id: string) => `/v2/crawlers/${id}/urls`,
  crawlerRequeue: (id: string) => `/v2/crawlers/${id}/urls/requeue`,
  crawlerParseTasks: (id: string) => `/v2/crawlers/${id}/parse-tasks`,
  crawlerParseTask: (id: string, taskId: string) => `/v2/crawlers/${id}/parse-tasks/${taskId}`,
  crawlerParseTaskRun: (id: string, taskId: string) => `/v2/crawlers/${id}/parse-tasks/${taskId}/run`,
  crawlerSnapshots: (id: string) => `/v2/crawlers/${id}/snapshots`,
  crawlerAttachments: (id: string) => `/v2/crawlers/${id}/attachments`,
  crawlerAttachmentsDownload: (id: string) => `/v2/crawlers/${id}/attachments/download`,
  crawlerAttachmentFile: (id: string, attachmentId: string) => `/v2/crawlers/${id}/attachments/${attachmentId}/file`,

  // ─────────── 运行 ───────────
  runLog: (runId: string) => `/v2/actor-runs/${runId}/log`,
  runLogStream: (runId: string) => `/v2/actor-runs/${runId}/log/stream`,

  // ─────────── Datasets ───────────
  datasets: '/v2/datasets',
  dataset: (id: string) => `/v2/datasets/${id}`,
  datasetItems: (id: string) => `/v2/datasets/${id}/items`,
  datasetItemsDownload: (id: string) => `/v2/datasets/${id}/items/download`,
  datasetDownload: (id: string, format: string) => `/v2/datasets/${id}/items/download?format=${format}`,

  // ─────────── KV Store ───────────
  kvStore: (id: string) => `/v2/key-value-stores/${id}`,
  kvKeys: (id: string) => `/v2/key-value-stores/${id}/keys`,
  kvRecord: (id: string, key: string) => `/v2/key-value-stores/${id}/records/${encodeURIComponent(key)}`,

  // ─────────── Request Queue ───────────
  queue: (id: string) => `/v2/request-queues/${id}`,
  queueRequests: (id: string) => `/v2/request-queues/${id}/requests`,

  // ─────────── Schedules / Webhooks / Tokens ───────────
  schedules: '/v2/schedules',
  schedule: (id: string) => `/v2/schedules/${id}`,
  webhooks: '/v2/webhooks',
  apiTokens: '/v2/api-tokens',
  apiToken: (id: string) => `/v2/api-tokens/${id}`,

  // ─────────── 快照 / AI ───────────
  snapshotContent: (id: string) => `/v2/snapshots/${id}/content`,
  snapshotDiff: (a: string, b: string) => `/v2/snapshots/diff?a=${a}&b=${b}`,
  aiGenerate: '/v2/ai/generate',
};
