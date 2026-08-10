import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
  primaryKey,
} from 'drizzle-orm/sqlite-core';

// ==================== 用户 ====================
export const apifyUserTable = sqliteTable('apify_user', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  role: text('role').notNull().default('user'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

// ==================== 通用 KV 存储 ====================
// 用于通知偏好等通用配置存储（stats.service.ts 中通过原始 SQL 访问）
export const kvTable = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value').notNull().default(''),
  updated_at: integer('updated_at').notNull(),
});

// ==================== Apify Actor ====================
export const apifyActorTable = sqliteTable('apify_actor', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').default(''),
  tags: text('tags').notNull().default('[]'),
  category: text('category').notNull().default('custom'),
  icon: text('icon').default(''),
  input_schema: text('input_schema').notNull().default('{}'),
  dataset_schema: text('dataset_schema').default('{}'),
  output_schema: text('output_schema').default('{}'),
  run_config: text('run_config').notNull().default('{}'),
  source_type: text('source_type').notNull().default('script'),
  source_code: text('source_code').default(''),
  http_template: text('http_template').default('{}'),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  default_dataset_id: text('default_dataset_id').default(''),
  default_kv_store_id: text('default_kv_store_id').default(''),
  default_request_queue_id: text('default_request_queue_id').default(''),
  is_public: integer('is_public').notNull().default(0),
  total_runs: integer('total_runs').notNull().default(0),
  last_run_at: text('last_run_at').default(''),
  last_run_status: text('last_run_status').default(''),
  created_by: text('created_by').default('system'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

// ==================== Apify Run ====================
export const apifyRunTable = sqliteTable('apify_run', {
  id: text('id').primaryKey(),
  actor_id: text('actor_id').notNull(),
  crawler_id: text('crawler_id').default(''),
  task_id: text('task_id').default(''),
  run_number: integer('run_number').notNull().default(1),
  status: text('status').notNull().default('pending'),
  trigger_type: text('trigger_type').notNull().default('manual'),
  input: text('input').default('{}'),
  output: text('output').default('{}'),
  started_at: text('started_at').default(''),
  finished_at: text('finished_at').default(''),
  duration_ms: integer('duration_ms').default(0),
  run_time_secs: real('run_time_secs').default(0),
  memory_mb: real('memory_mb').default(0),
  items_count: integer('items_count').default(0),
  requests_count: integer('requests_count').default(0),
  retry_count: integer('retry_count').default(0),
  dataset_id: text('dataset_id').default(''),
  kv_store_id: text('kv_store_id').default(''),
  request_queue_id: text('request_queue_id').default(''),
  error: text('error').default(''),
  status_message: text('status_message').default(''),
  user_id: text('user_id').default(''),
  config_snapshot: text('config_snapshot').default('{}'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull().default(''),
});

// ==================== Apify Dataset ====================
export const apifyDatasetTable = sqliteTable('apify_dataset', {
  id: text('id').primaryKey(),
  name: text('name').default(''),
  actor_id: text('actor_id').notNull(),
  crawler_id: text('crawler_id').default(''),
  run_id: text('run_id').default(''),
  item_count: integer('item_count').default(0),
  cleaned: integer('cleaned').default(0),
  created_at: text('created_at').notNull(),
});

// ==================== Apify Bookmark ====================
export const apifyBookmarkTable = sqliteTable('apify_bookmark', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  actor_id: text('actor_id').notNull(),
  created_at: text('created_at').notNull(),
});

// ==================== Apify Request Queue ====================
export const apifyRequestQueueTable = sqliteTable(
  'apify_request_queue',
  {
    id: text('id').primaryKey(),
    name: text('name').default(''),
    actor_id: text('actor_id').notNull(),
    run_id: text('run_id').default(''),
    total_request_count: integer('total_request_count').default(0),
    handled_request_count: integer('handled_request_count').default(0),
    pending_request_count: integer('pending_request_count').default(0),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_apify_rq_actor').on(table.actor_id)],
);

// ==================== Apify Request Queue Item ====================
export const apifyRequestQueueItemTable = sqliteTable(
  'apify_request_queue_item',
  {
    id: text('id').primaryKey(),
    queue_id: text('queue_id').notNull(),
    url: text('url').notNull(),
    unique_key: text('unique_key').notNull(),
    method: text('method').default('GET'),
    headers: text('headers').default('{}'),
    payload: text('payload').default(''),
    priority: integer('priority').default(0),
    status: text('status').default('pending'),
    retry_count: integer('retry_count').default(0),
    max_retries: integer('max_retries').default(3),
    error: text('error').default(''),
    handled_at: text('handled_at').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_apify_rqi_queue').on(table.queue_id),
    index('idx_apify_rqi_status').on(table.status),
    // 与建库迁移保持一致（database.service.ts 实为 CREATE UNIQUE INDEX），批量入队 ON CONFLICT 依赖唯一性
    uniqueIndex('idx_apify_rqi_unique').on(table.queue_id, table.unique_key),
  ],
);

// ==================== Apify API Token ====================
export const apifyApiTokenTable = sqliteTable('apify_api_token', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default(''),
  token: text('token').notNull(),
  user_id: text('user_id').notNull(),
  scopes: text('scopes').notNull().default('*'),
  status: text('status').notNull().default('NORMAL'),
  last_used_at: text('last_used_at').default(''),
  expires_at: text('expires_at').default(''),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

// ==================== Apify Webhook ====================
export const apifyWebhookTable = sqliteTable(
  'apify_webhook',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default(''),
    actor_id: text('actor_id').notNull().default(''),
    crawler_id: text('crawler_id').default(''),
    event_type: text('event_type').notNull().default('RUN.FINISHED'),
    request_url: text('request_url').notNull().default(''),
    request_method: text('request_method').notNull().default('POST'),
    request_headers: text('request_headers').default('{}'),
    request_body: text('request_body').default(''),
    is_enabled: integer('is_enabled').notNull().default(1),
    last_called_at: text('last_called_at').default(''),
    call_count: integer('call_count').notNull().default(0),
    last_status: text('last_status').default(''),
    created_by: text('created_by').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_apify_webhook_actor').on(table.actor_id)],
);

// ==================== Apify Schedule ====================
export const apifyScheduleTable = sqliteTable(
  'apify_schedule',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default(''),
    description: text('description').default(''),
    cron_expression: text('cron_expression').notNull().default(''),
    timezone: text('timezone').notNull().default('UTC'),
    is_enabled: integer('is_enabled').notNull().default(1),
    is_exclusive: integer('is_exclusive').notNull().default(0),
    actions: text('actions').default('[]'),
    last_run_at: text('last_run_at').default(''),
    next_run_at: text('next_run_at').default(''),
    created_by: text('created_by').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_apify_schedule_created_by').on(table.created_by)],
);

// ==================== Apify Actor Version ====================
export const apifyActorVersionTable = sqliteTable(
  'apify_actor_version',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    actor_id: text('actor_id').notNull(),
    version: integer('version').notNull(),
    source_code: text('source_code').default(''),
    input_schema: text('input_schema').default('{}'),
    run_config: text('run_config').default('{}'),
    http_template: text('http_template').default('{}'),
    change_note: text('change_note').default(''),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_apify_version_actor').on(table.actor_id, table.version),
  ],
);

// ==================== Apify Run Log ====================
export const apifyRunLogTable = sqliteTable(
  'apify_run_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    run_id: text('run_id').notNull(),
    level: text('level').notNull().default('info'),
    message: text('message').notNull(),
    detail: text('detail').default('{}'),
    timestamp: text('timestamp').notNull(),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_apify_log_run').on(table.run_id, table.timestamp),
    index('idx_apify_log_level').on(table.level),
  ],
);

// ==================== Apify Dataset Item ====================
export const apifyDatasetItemTable = sqliteTable(
  'apify_dataset_item',
  {
    id: text('id').primaryKey(),
    dataset_id: text('dataset_id').notNull(),
    data: text('data').notNull().default('{}'),
    index: integer('index').notNull().default(0),
    hash: text('hash').notNull().default(''),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_apify_dsi_dataset').on(table.dataset_id),
    index('idx_apify_dsi_idx').on(table.dataset_id, table.index),
    uniqueIndex('uq_apify_dsi_hash').on(table.dataset_id, table.hash),
  ],
);

// ==================== Apify KV Store ====================
export const apifyKvStoreTable = sqliteTable(
  'apify_kv_store',
  {
    id: text('id').notNull(),
    name: text('name').notNull(),
    actor_id: text('actor_id').default(''),
    key: text('key').notNull(),
    value: text('value').notNull().default(''),
    content_type: text('content_type').default('json'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id, table.key] }),
    index('idx_apify_kv_actor').on(table.actor_id),
  ],
);

// ==================== Apify Task ====================
export const apifyTaskTable = sqliteTable(
  'apify_task',
  {
    id: text('id').primaryKey(),
    actor_id: text('actor_id').notNull(),
    crawler_id: text('crawler_id').default(''),
    name: text('name').notNull(),
    description: text('description').default(''),
    input: text('input').default('{}'),
    schedule_id: text('schedule_id').default(''),
    is_public: integer('is_public').notNull().default(0),
    created_by: text('created_by').notNull().default(''),
    total_runs: integer('total_runs').notNull().default(0),
    last_run_at: text('last_run_at').default(''),
    last_run_status: text('last_run_status').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_apify_task_actor').on(table.actor_id),
    index('idx_apify_task_created_by').on(table.created_by),
  ],
);

// ==================== Apify Issue ====================
export const apifyIssueTable = sqliteTable(
  'apify_issue',
  {
    id: text('id').primaryKey(),
    actor_id: text('actor_id').notNull(),
    title: text('title').notNull(),
    status: text('status').notNull().default('open'),
    severity: text('severity').notNull().default('medium'),
    reporter: text('reporter').default('system'),
    description: text('description').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_apify_issue_actor').on(table.actor_id),
    index('idx_apify_issue_status').on(table.status),
  ],
);

// ==================== Apify Review ====================
export const apifyReviewTable = sqliteTable(
  'apify_review',
  {
    id: text('id').primaryKey(),
    actor_id: text('actor_id').notNull(),
    author: text('author').notNull(),
    rating: integer('rating').notNull().default(5),
    text: text('text').default(''),
    helpful_count: integer('helpful_count').notNull().default(0),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_apify_review_actor').on(table.actor_id)],
);

// ==================== 整站采集：爬虫实体 ====================
// 独立于 Actor（不再复用 httpTemplate.mode='site'），字段映射自 crawl/site-config.ts SiteConfig + parseRules
export const apifyCrawlerTable = sqliteTable(
  'apify_crawler',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default(''),
    description: text('description').default(''),
    start_urls: text('start_urls').notNull().default('[]'),
    allowed_domains: text('allowed_domains').notNull().default('[]'),
    sitemap_url: text('sitemap_url').default(''),
    respect_robots: integer('respect_robots').notNull().default(1),
    per_host_delay_ms: integer('per_host_delay_ms').notNull().default(800),
    max_concurrency: integer('max_concurrency').notNull().default(5),
    max_pages_per_run: integer('max_pages_per_run').notNull().default(20000),
    refresh_interval_days: integer('refresh_interval_days').notNull().default(7),
    timeout_sec: integer('timeout_sec').notNull().default(3600),
    retry_config: text('retry_config').notNull().default('{}'),
    snapshot_policy: text('snapshot_policy').notNull().default('{}'),
    parse_rules: text('parse_rules').notNull().default('[]'),
    // 多解析任务（权威配置）：[{ id, name, description?, enabled?, urlPattern?, categoryPatterns?, rules: ParseRule[] }]
    // parse_rules 列保留为 task 'default' 的兼容镜像
    parse_tasks: text('parse_tasks').notNull().default('[]'),
    category_rules: text('category_rules').notNull().default('[]'),
    proxy_urls: text('proxy_urls').notNull().default('[]'),
    browser_config: text('browser_config').default('null'),
    // 平台化：模板溯源 + 附件识别规则 + 质检阈值（gov-template 模块消费）
    template_id: text('template_id').notNull().default(''),
    attachment_rules: text('attachment_rules').notNull().default('[]'),
    quality_thresholds: text('quality_thresholds').notNull().default('{}'),
    // 招投标垂直：站点地区（省）分组 + 附件大小上限（MB）
    region: text('region').notNull().default(''),
    attachment_max_mb: integer('attachment_max_mb').notNull().default(200),
    status: text('status').notNull().default('active'),
    default_dataset_id: text('default_dataset_id').default(''),
    total_runs: integer('total_runs').notNull().default(0),
    last_run_at: text('last_run_at').default(''),
    last_run_status: text('last_run_status').default(''),
    created_by: text('created_by').default('system'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_apify_crawler_created_by').on(table.created_by),
    index('idx_apify_crawler_status').on(table.status),
  ],
);

// ==================== 整站采集：URL Frontier ====================
// 持久化 URL 前沿（跨 run 存活），模块 A 爬虫维护
export const apifySiteUrlTable = sqliteTable(
  'apify_site_url',
  {
    id: text('id').primaryKey(),
    crawler_id: text('crawler_id').default(''),
    site_id: text('site_id').notNull(),
    url: text('url').notNull(),
    url_normalized: text('url_normalized').notNull(),
    status: text('status').notNull().default('queued'), // queued/processing/fetched/failed/skipped
    depth: integer('depth').notNull().default(0),
    priority: integer('priority').notNull().default(0),
    referrer: text('referrer').default(''),
    category: text('category').default(''),
    redirect_to: text('redirect_to').default(''),
    last_sha256: text('last_sha256').default(''),
    last_fetched_at: text('last_fetched_at').default(''),
    next_fetch_at: text('next_fetch_at').default(''),
    retry_count: integer('retry_count').notNull().default(0),
    max_retries: integer('max_retries').notNull().default(3),
    error: text('error').default(''),
    discovered_at: text('discovered_at').notNull(),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_apify_site_url_site_url').on(
      table.site_id,
      table.url_normalized,
    ),
    index('idx_apify_site_url_status').on(table.site_id, table.status),
  ],
);

// ==================== 整站采集：快照索引 ====================
// 快照文件在 data/snapshots/<siteId>/，此处只存索引；模块 A 产出 / 模块 B 消费
export const apifySnapshotTable = sqliteTable(
  'apify_snapshot',
  {
    id: text('id').primaryKey(),
    crawler_id: text('crawler_id').default(''),
    site_id: text('site_id').notNull(),
    url_id: text('url_id').default(''),
    url: text('url').notNull(),
    category: text('category').default(''),
    final_url: text('final_url').default(''),
    status_code: integer('status_code').notNull().default(0),
    mime_type: text('mime_type').default(''),
    charset: text('charset').default(''),
    sha256: text('sha256').notNull(),
    size: integer('size').notNull().default(0),
    gz_size: integer('gz_size').notNull().default(0),
    stored_path: text('stored_path').notNull(),
    response_headers: text('response_headers').default('{}'),
    fetched_at: text('fetched_at').notNull(),
    version: integer('version').notNull().default(1),
    parse_status: text('parse_status').notNull().default('pending'), // pending/done/failed/skipped
    parse_error: text('parse_error').default(''),
    parsed_at: text('parsed_at').default(''),
    dataset_id: text('dataset_id').default(''),
    dataset_item_id: text('dataset_item_id').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull().default(''),
  },
  (table) => [
    uniqueIndex('uq_apify_snapshot_sha').on(table.sha256),
    index('idx_apify_snapshot_site').on(table.site_id, table.fetched_at),
    index('idx_apify_snapshot_parse').on(table.site_id, table.parse_status),
  ],
);

// ==================== 整站采集：解析任务状态 ====================
// 每快照 × 每解析任务的状态（惰性：无行 = pending）；task 'default' 与快照 parse_status 列镜像
export const apifyParseStateTable = sqliteTable(
  'apify_parse_state',
  {
    id: text('id').primaryKey(),
    snapshot_id: text('snapshot_id').notNull(),
    task_id: text('task_id').notNull(),
    crawler_id: text('crawler_id').notNull().default(''),
    status: text('status').notNull().default('pending'), // pending/done/skipped/failed
    dataset_id: text('dataset_id').default(''),
    dataset_item_id: text('dataset_item_id').default(''),
    error: text('error').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull().default(''),
  },
  (table) => [
    uniqueIndex('uq_apify_parse_state_snapshot_task').on(
      table.snapshot_id,
      table.task_id,
    ),
    index('idx_apify_parse_state_task').on(table.task_id, table.status),
    index('idx_apify_parse_state_crawler').on(
      table.crawler_id,
      table.task_id,
      table.status,
    ),
  ],
);

// ==================== 政务平台：附件索引 ====================
// 解析阶段识别附件链接（attachmentRules 正则）→ pending；下载 worker 落盘
// data/attachments/<crawlerId>/<yyyy>/<hash12>-<name>，stored_path 存相对附件根目录路径
export const apifyAttachmentTable = sqliteTable(
  'apify_attachment',
  {
    id: text('id').primaryKey(),
    crawler_id: text('crawler_id').notNull().default(''),
    snapshot_id: text('snapshot_id').notNull().default(''),
    dataset_item_id: text('dataset_item_id').notNull().default(''),
    url: text('url').notNull(),
    name: text('name').notNull().default(''),
    source_url: text('source_url').notNull().default(''),
    stored_path: text('stored_path').default(''),
    // 内容 SHA256（下载后计算，全局去重：同文件不重复存储）
    sha256: text('sha256').default(''),
    size: integer('size').notNull().default(0),
    mime_type: text('mime_type').default(''),
    status: text('status').notNull().default('pending'), // pending/downloading/done/failed
    error: text('error').default(''),
    downloaded_at: text('downloaded_at').default(''),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull().default(''),
  },
  (table) => [
    uniqueIndex('uq_apify_attachment_crawler_snapshot_url').on(
      table.crawler_id,
      table.snapshot_id,
      table.url,
    ),
    index('idx_apify_attachment_crawler_status').on(table.crawler_id, table.status),
  ],
);

// ==================== 政务平台：质检报告 ====================
// 解析 run 结束后自动生成：命中率/空值率/完整性环比 + 疑似改版提示，thresholds 为判定阈值快照
export const apifyQualityReportTable = sqliteTable(
  'apify_quality_report',
  {
    id: text('id').primaryKey(),
    crawler_id: text('crawler_id').notNull().default(''),
    run_id: text('run_id').notNull().default(''),
    scenario: text('scenario').default(''),
    status: text('status').notNull().default('pass'), // pass/warn/fail
    metrics: text('metrics').notNull().default('{}'),
    thresholds: text('thresholds').notNull().default('{}'),
    issues: text('issues').notNull().default('[]'),
    created_at: text('created_at').notNull(),
  },
  (table) => [index('idx_apify_quality_crawler_created').on(table.crawler_id, table.created_at)],
);

// ==================== 招投标垂直：公告索引 ====================
// 解析落库时同步写入（招投标场景），支撑项目关联/多维筛选/导出台账。
// 金额列从 item data JSON 提取（预算/中标），索引与筛选直接用列查询。
export const apifyTenderItemTable = sqliteTable(
  'apify_tender_item',
  {
    id: text('id').primaryKey(),
    dataset_item_id: text('dataset_item_id').notNull(),
    dataset_id: text('dataset_id').notNull().default(''),
    crawler_id: text('crawler_id').notNull().default(''),
    region: text('region').notNull().default(''),
    title: text('title').notNull().default(''),
    tender_no: text('tender_no').notNull().default(''),
    tender_type: text('tender_type').notNull().default(''),
    publisher: text('publisher').notNull().default(''),
    publish_at: text('publish_at').default(''),
    budget_amount: real('budget_amount').notNull().default(0),
    win_amount: real('win_amount').notNull().default(0),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_apify_tender_no').on(table.tender_no),
    index('idx_apify_tender_crawler').on(table.crawler_id, table.created_at),
    index('idx_apify_tender_type').on(table.tender_type),
    index('idx_apify_tender_publish').on(table.publish_at),
  ],
);

// ==================== 政务平台：场景模板 ====================
// 内置模板由 gov-template/templates.ts 种子写入（builtin=1），config 为 GovTemplateConfig JSON
export const govTemplateTable = sqliteTable(
  'gov_template',
  {
    id: text('id').primaryKey(), // 场景 id 复用（tender 等），自定义模板用 uid
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    scenario: text('scenario').notNull(),
    config: text('config').notNull().default('{}'),
    builtin: integer('builtin').notNull().default(1),
    enabled: integer('enabled').notNull().default(1),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_gov_template_scenario').on(table.scenario)],
);

// ==================== 审计日志 ====================
export const auditLogTable = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    actor: text('actor').notNull().default(''),
    action: text('action').notNull(), // create/update/delete/run/parse...
    entity_type: text('entity_type').notNull().default(''),
    entity_id: text('entity_id').default(''),
    detail: text('detail').default('{}'),
    ip: text('ip').default(''),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_audit_entity').on(table.entity_type, table.entity_id),
    index('idx_audit_created').on(table.created_at),
  ],
);
