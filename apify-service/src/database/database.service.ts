import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { drizzle, LibSQLDatabase } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client';
import { migrateSiteActorToCrawler, buildDefaultParseTask } from '../crawl/crawler-migration';
import { backfillTenderTemplate } from '../crawl/tender-backfill';
import * as path from 'path';
import * as fs from 'fs';
import * as schema from './schema';

/**
 * Apify 数据库服务
 *
 * 与主后端共享同一 SQLite 数据库文件。
 * 数据库路径通过 APIFY_DB_PATH 环境变量配置，
 * 默认指向项目根目录的 data/app.db。
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  public db!: LibSQLDatabase<typeof schema>;
  private client!: ReturnType<typeof createClient>;
  private initPromise: Promise<void> | null = null;

  constructor() {
    this.initialize();
  }

  private initialize(): void {
    // 数据库路径：环境变量 > 默认路径
    const dbPath =
      process.env.APIFY_DB_PATH ||
      path.resolve(process.cwd(), 'data', 'app.db');
    const isTurso = !!process.env.TURSO_DATABASE_URL;

    this.client = isTurso
      ? createClient({
          url: process.env.TURSO_DATABASE_URL!,
          authToken: process.env.TURSO_AUTH_TOKEN,
        })
      : (() => {
          const dir = path.dirname(dbPath);
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }
          this.logger.log(`SQLite 数据库: ${dbPath}`);
          return createClient({ url: `file:${dbPath}` });
        })();

    // Drizzle ORM 实例（绑定 schema 实现类型安全查询）
    this.db = drizzle(this.client, { schema });

    this.logger.log(
      isTurso
        ? `数据库连接: Turso (${process.env.TURSO_DATABASE_URL})`
        : `数据库连接: SQLite (${dbPath})`,
    );
  }

  /**
   * 获取已初始化的 drizzle 实例
   */
  async getDb(): Promise<LibSQLDatabase<typeof schema>> {
    await this.ensureInit();
    return this.db;
  }

  /**
   * 获取原始 libSQL 客户端
   */
  async getRawClient(): Promise<ReturnType<typeof createClient>> {
    await this.ensureInit();
    return this.client;
  }

  /**
   * 简化的 SQL 执行方法
   */
  async exec(sql: string, args?: any[]): Promise<any> {
    const client = await this.getRawClient();
    return client.execute(sql, args);
  }

  /**
   * 初始化数据库：设置 PRAGMA + 建表（幂等，只执行一次）
   */
  async ensureInit(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.runInit();
    }
    return this.initPromise;
  }

  private async runInit(): Promise<void> {
    const isTurso = !!process.env.TURSO_DATABASE_URL;

    try {
      // 本地模式 SQLite 性能 PRAGMA
      if (!isTurso) {
        await this.client.execute('PRAGMA journal_mode = WAL');
        // WAL 下 NORMAL 足够安全（崩溃仅丢最近提交，不损坏）；FULL 每事务 fsync 偏慢
        await this.client.execute('PRAGMA synchronous = NORMAL');
        // 并发写等待：避免 SQLITE_BUSY（多 run 并发导入 manifest 时频繁触发）
        await this.client.execute('PRAGMA busy_timeout = 10000');
        // 页缓存 16MB（默认 2MB），快照/URL 大表扫描受益
        await this.client.execute('PRAGMA cache_size = -16384');
        // 内存临时表（排序/分组）
        await this.client.execute('PRAGMA temp_store = MEMORY');
        // mmap 读（大表顺序扫描提速）
        await this.client.execute('PRAGMA mmap_size = 268435456');
      }

      // Apify 核心表
      const TABLE_SQLS = [
        `CREATE TABLE IF NOT EXISTS apify_actor (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', category TEXT NOT NULL DEFAULT 'custom', icon TEXT DEFAULT '', input_schema TEXT NOT NULL DEFAULT '{}', dataset_schema TEXT DEFAULT '{}', output_schema TEXT DEFAULT '{}', run_config TEXT NOT NULL DEFAULT '{}', source_type TEXT NOT NULL DEFAULT 'script', source_code TEXT DEFAULT '', http_template TEXT DEFAULT '{}', status TEXT NOT NULL DEFAULT 'draft', version INTEGER NOT NULL DEFAULT 1, default_dataset_id TEXT DEFAULT '', default_kv_store_id TEXT DEFAULT '', default_request_queue_id TEXT DEFAULT '', is_public INTEGER NOT NULL DEFAULT 0, total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_by TEXT DEFAULT 'system', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_run (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', task_id TEXT DEFAULT '', run_number INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending', trigger_type TEXT NOT NULL DEFAULT 'manual', input TEXT DEFAULT '{}', output TEXT DEFAULT '{}', started_at TEXT DEFAULT '', finished_at TEXT DEFAULT '', duration_ms INTEGER DEFAULT 0, run_time_secs REAL DEFAULT 0, memory_mb REAL DEFAULT 0, items_count INTEGER DEFAULT 0, requests_count INTEGER DEFAULT 0, retry_count INTEGER DEFAULT 0, dataset_id TEXT DEFAULT '', kv_store_id TEXT DEFAULT '', request_queue_id TEXT DEFAULT '', error TEXT DEFAULT '', status_message TEXT DEFAULT '', user_id TEXT DEFAULT '', config_snapshot TEXT DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,

        `CREATE TABLE IF NOT EXISTS apify_dataset (id TEXT PRIMARY KEY, name TEXT DEFAULT '', actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', run_id TEXT DEFAULT '', item_count INTEGER DEFAULT 0, cleaned INTEGER DEFAULT 0, created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_request_queue (id TEXT PRIMARY KEY, name TEXT DEFAULT '', actor_id TEXT NOT NULL, run_id TEXT DEFAULT '', total_request_count INTEGER DEFAULT 0, handled_request_count INTEGER DEFAULT 0, pending_request_count INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_bookmark (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT NOT NULL, created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_api_token (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', token TEXT NOT NULL, user_id TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '*', status TEXT NOT NULL DEFAULT 'NORMAL', last_used_at TEXT DEFAULT '', expires_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // Apify 增强表
        `CREATE TABLE IF NOT EXISTS apify_actor_version (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT NOT NULL, version INTEGER NOT NULL, source_code TEXT DEFAULT '', input_schema TEXT DEFAULT '{}', run_config TEXT DEFAULT '{}', http_template TEXT DEFAULT '{}', change_note TEXT DEFAULT '', created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_run_log (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'info', message TEXT NOT NULL, detail TEXT DEFAULT '{}', timestamp TEXT NOT NULL, created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_dataset_item (id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', "index" INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_kv_store (id TEXT NOT NULL, name TEXT NOT NULL, actor_id TEXT DEFAULT '', key TEXT NOT NULL, value TEXT NOT NULL DEFAULT '', content_type TEXT DEFAULT 'json', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (id, key))`,

        `CREATE TABLE IF NOT EXISTS apify_task (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, crawler_id TEXT DEFAULT '', name TEXT NOT NULL, description TEXT DEFAULT '', input TEXT DEFAULT '{}', schedule_id TEXT DEFAULT '', is_public INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL DEFAULT '', total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_issue (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', severity TEXT NOT NULL DEFAULT 'medium', reporter TEXT DEFAULT 'system', description TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_review (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, author TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 5, text TEXT DEFAULT '', helpful_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_schedule (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '', cron_expression TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT 'UTC', is_enabled INTEGER NOT NULL DEFAULT 1, is_exclusive INTEGER NOT NULL DEFAULT 0, actions TEXT DEFAULT '[]', last_run_at TEXT DEFAULT '', next_run_at TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_webhook (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', actor_id TEXT NOT NULL DEFAULT '', crawler_id TEXT DEFAULT '', event_type TEXT NOT NULL DEFAULT 'RUN.FINISHED', request_url TEXT NOT NULL DEFAULT '', request_method TEXT NOT NULL DEFAULT 'POST', request_headers TEXT DEFAULT '{}', request_body TEXT DEFAULT '', is_enabled INTEGER NOT NULL DEFAULT 1, last_called_at TEXT DEFAULT '', call_count INTEGER NOT NULL DEFAULT 0, last_status TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // request_queue_item 表（主后端 database.service.ts 中缺失此表的 CREATE，这里补上）
        `CREATE TABLE IF NOT EXISTS apify_request_queue_item (id TEXT PRIMARY KEY, queue_id TEXT NOT NULL, url TEXT NOT NULL, unique_key TEXT NOT NULL, method TEXT DEFAULT 'GET', headers TEXT DEFAULT '{}', payload TEXT DEFAULT '', priority INTEGER DEFAULT 0, status TEXT DEFAULT 'pending', retry_count INTEGER DEFAULT 0, max_retries INTEGER DEFAULT 3, error TEXT DEFAULT '', handled_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // kv 表（用于通知偏好存储）
        `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')))`,

        // 审计日志（配置变更留痕）
        `CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, entity_type TEXT NOT NULL DEFAULT '', entity_id TEXT DEFAULT '', detail TEXT DEFAULT '{}', ip TEXT DEFAULT '', created_at TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log (entity_type, entity_id)`,
        `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at)`,

        // 整站采集：爬虫实体（独立于 Actor）
        `CREATE TABLE IF NOT EXISTS apify_crawler (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '', start_urls TEXT NOT NULL DEFAULT '[]', allowed_domains TEXT NOT NULL DEFAULT '[]', sitemap_url TEXT DEFAULT '', respect_robots INTEGER NOT NULL DEFAULT 1, per_host_delay_ms INTEGER NOT NULL DEFAULT 800, max_concurrency INTEGER NOT NULL DEFAULT 5, max_pages_per_run INTEGER NOT NULL DEFAULT 20000, refresh_interval_days INTEGER NOT NULL DEFAULT 7, timeout_sec INTEGER NOT NULL DEFAULT 3600, retry_config TEXT NOT NULL DEFAULT '{}', snapshot_policy TEXT NOT NULL DEFAULT '{}', parse_rules TEXT NOT NULL DEFAULT '[]', parse_tasks TEXT NOT NULL DEFAULT '[]', proxy_urls TEXT NOT NULL DEFAULT '[]', browser_config TEXT DEFAULT 'null', status TEXT NOT NULL DEFAULT 'active', default_dataset_id TEXT DEFAULT '', total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_by TEXT DEFAULT 'system', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // 整站采集：URL Frontier（跨 run 持久化）
        `CREATE TABLE IF NOT EXISTS apify_site_url (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL, url TEXT NOT NULL, url_normalized TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', depth INTEGER NOT NULL DEFAULT 0, priority INTEGER NOT NULL DEFAULT 0, referrer TEXT DEFAULT '', redirect_to TEXT DEFAULT '', last_sha256 TEXT DEFAULT '', last_fetched_at TEXT DEFAULT '', next_fetch_at TEXT DEFAULT '', retry_count INTEGER NOT NULL DEFAULT 0, max_retries INTEGER NOT NULL DEFAULT 3, error TEXT DEFAULT '', discovered_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // 整站采集：快照索引（文件在 data/snapshots/）
        `CREATE TABLE IF NOT EXISTS apify_snapshot (id TEXT PRIMARY KEY, crawler_id TEXT DEFAULT '', site_id TEXT NOT NULL, url_id TEXT DEFAULT '', url TEXT NOT NULL, final_url TEXT DEFAULT '', status_code INTEGER NOT NULL DEFAULT 0, mime_type TEXT DEFAULT '', charset TEXT DEFAULT '', sha256 TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, gz_size INTEGER NOT NULL DEFAULT 0, stored_path TEXT NOT NULL, response_headers TEXT DEFAULT '{}', fetched_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, parse_status TEXT NOT NULL DEFAULT 'pending', parse_error TEXT DEFAULT '', parsed_at TEXT DEFAULT '', dataset_id TEXT DEFAULT '', dataset_item_id TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,

        // 整站采集：解析任务状态（每快照 × 每任务；无行 = pending）
        `CREATE TABLE IF NOT EXISTS apify_parse_state (id TEXT PRIMARY KEY, snapshot_id TEXT NOT NULL, task_id TEXT NOT NULL, crawler_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', dataset_id TEXT DEFAULT '', dataset_item_id TEXT DEFAULT '', error TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,

        // 政务平台：场景模板（内置模板种子 + 未来自定义模板）
        `CREATE TABLE IF NOT EXISTS gov_template (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', scenario TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', builtin INTEGER NOT NULL DEFAULT 1, enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // 政务平台：附件索引（解析阶段识别 → 下载 worker 落盘）
        `CREATE TABLE IF NOT EXISTS apify_attachment (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', snapshot_id TEXT NOT NULL DEFAULT '', dataset_item_id TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', stored_path TEXT DEFAULT '', size INTEGER NOT NULL DEFAULT 0, mime_type TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', error TEXT DEFAULT '', downloaded_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,

        // 政务平台：质检报告（解析 run 后自动生成）
        `CREATE TABLE IF NOT EXISTS apify_quality_report (id TEXT PRIMARY KEY, crawler_id TEXT NOT NULL DEFAULT '', run_id TEXT NOT NULL DEFAULT '', scenario TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pass', metrics TEXT NOT NULL DEFAULT '{}', thresholds TEXT NOT NULL DEFAULT '{}', issues TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)`,

        // 招投标垂直：公告索引（项目关联/多维筛选/导出台账）
        `CREATE TABLE IF NOT EXISTS apify_tender_item (id TEXT PRIMARY KEY, dataset_item_id TEXT NOT NULL, dataset_id TEXT NOT NULL DEFAULT '', crawler_id TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', tender_no TEXT NOT NULL DEFAULT '', tender_type TEXT NOT NULL DEFAULT '', publisher TEXT NOT NULL DEFAULT '', publish_at TEXT DEFAULT '', budget_amount REAL NOT NULL DEFAULT 0, win_amount REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
      ];
      for (const sql of TABLE_SQLS) {
        await this.client.execute(sql);
      }

      // 兼容性迁移：为已有表补充索引
      const MIGRATION_SQLS = [
        // apify_actor
        `CREATE INDEX IF NOT EXISTS idx_apify_actor_status ON apify_actor (status)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_actor_category ON apify_actor (category)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_actor_updated ON apify_actor (updated_at)`,
        // apify_run（运行列表高频：按 actor/crawler + 时间倒序）
        `CREATE INDEX IF NOT EXISTS idx_apify_run_actor ON apify_run (actor_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_status ON apify_run (status)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_created ON apify_run (created_at)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_actor_created ON apify_run (actor_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_crawler_created ON apify_run (crawler_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_task ON apify_run (task_id)`,
        // apify_dataset
        `CREATE INDEX IF NOT EXISTS idx_apify_ds_actor ON apify_dataset (actor_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_ds_cleaned ON apify_dataset (cleaned)`,
        // apify_api_token
        `CREATE INDEX IF NOT EXISTS idx_apify_token_user ON apify_api_token (user_id)`,
        // apify_bookmark
        `CREATE INDEX IF NOT EXISTS idx_apify_bookmark_user ON apify_bookmark (user_id)`,
        // apify_request_queue
        `CREATE INDEX IF NOT EXISTS idx_apify_rq_actor ON apify_request_queue (actor_id)`,
        // apify_request_queue_item
        `CREATE INDEX IF NOT EXISTS idx_apify_rqi_queue ON apify_request_queue_item (queue_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_rqi_status ON apify_request_queue_item (status)`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_apify_rqi_unique ON apify_request_queue_item (queue_id, unique_key)`,
        // apify_webhook
        `CREATE INDEX IF NOT EXISTS idx_apify_webhook_actor ON apify_webhook (actor_id)`,
        // apify_schedule
        `CREATE INDEX IF NOT EXISTS idx_apify_schedule_created_by ON apify_schedule (created_by)`,
        // apify_actor_version
        `CREATE INDEX IF NOT EXISTS idx_apify_version_actor ON apify_actor_version (actor_id, version)`,
        // apify_run_log
        `CREATE INDEX IF NOT EXISTS idx_apify_log_run ON apify_run_log (run_id, timestamp)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_log_level ON apify_run_log (level)`,
        // apify_dataset_item
        `CREATE INDEX IF NOT EXISTS idx_apify_dsi_dataset ON apify_dataset_item (dataset_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_dsi_idx ON apify_dataset_item (dataset_id, "index")`,
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_apify_dsi_hash ON apify_dataset_item (dataset_id, hash)`,
        // apify_kv_store
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_apify_kv_key ON apify_kv_store (id, key)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_kv_actor ON apify_kv_store (actor_id)`,
        // apify_task
        `CREATE INDEX IF NOT EXISTS idx_apify_task_actor ON apify_task (actor_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_task_created_by ON apify_task (created_by)`,
        // apify_issue
        `CREATE INDEX IF NOT EXISTS idx_apify_issue_actor ON apify_issue (actor_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_issue_status ON apify_issue (status)`,
        // apify_review
        `CREATE INDEX IF NOT EXISTS idx_apify_review_actor ON apify_review (actor_id)`,
        // apify_site_url
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_apify_site_url_site_url ON apify_site_url (site_id, url_normalized)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_site_url_status ON apify_site_url (site_id, status)`,
        // apify_snapshot
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_apify_snapshot_sha ON apify_snapshot (sha256)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_snapshot_site ON apify_snapshot (site_id, fetched_at)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_snapshot_parse ON apify_snapshot (site_id, parse_status)`,
        // apify_crawler
        `CREATE INDEX IF NOT EXISTS idx_apify_crawler_created_by ON apify_crawler (created_by)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_crawler_status ON apify_crawler (status)`,
        // apify_parse_state
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_apify_parse_state_snapshot_task ON apify_parse_state (snapshot_id, task_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_parse_state_task ON apify_parse_state (task_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_parse_state_crawler ON apify_parse_state (crawler_id, task_id, status)`,
        // gov_template
        `CREATE INDEX IF NOT EXISTS idx_gov_template_scenario ON gov_template (scenario)`,
        // apify_attachment
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_apify_attachment_crawler_snapshot_url ON apify_attachment (crawler_id, snapshot_id, url)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_attachment_crawler_status ON apify_attachment (crawler_id, status)`,
        // apify_quality_report
        `CREATE INDEX IF NOT EXISTS idx_apify_quality_crawler_created ON apify_quality_report (crawler_id, created_at)`,
        // apify_tender_item
        `CREATE INDEX IF NOT EXISTS idx_apify_tender_no ON apify_tender_item (tender_no)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_tender_crawler ON apify_tender_item (crawler_id, created_at)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_tender_type ON apify_tender_item (tender_type)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_tender_publish ON apify_tender_item (publish_at)`,
      ];
      for (const sql of MIGRATION_SQLS) {
        try {
          await this.client.execute(sql);
        } catch {
          /* 索引已存在时忽略 */
        }
      }

      // 兼容性迁移：为存量表补充缺失列（幂等：先查列是否存在再 ALTER）
      const ALTER_MIGRATIONS: Array<{
        table: string;
        column: string;
        sql: string;
      }> = [
        {
          table: 'apify_run',
          column: 'updated_at',
          sql: `ALTER TABLE apify_run ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''`,
        },
        {
          table: 'apify_snapshot',
          column: 'updated_at',
          sql: `ALTER TABLE apify_snapshot ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''`,
        },
        // 爬虫实体化：6 张存量表补 crawler_id 列
        { table: 'apify_run', column: 'crawler_id', sql: `ALTER TABLE apify_run ADD COLUMN crawler_id TEXT DEFAULT ''` },
        { table: 'apify_dataset', column: 'crawler_id', sql: `ALTER TABLE apify_dataset ADD COLUMN crawler_id TEXT DEFAULT ''` },
        { table: 'apify_site_url', column: 'crawler_id', sql: `ALTER TABLE apify_site_url ADD COLUMN crawler_id TEXT DEFAULT ''` },
        { table: 'apify_snapshot', column: 'crawler_id', sql: `ALTER TABLE apify_snapshot ADD COLUMN crawler_id TEXT DEFAULT ''` },
        { table: 'apify_webhook', column: 'crawler_id', sql: `ALTER TABLE apify_webhook ADD COLUMN crawler_id TEXT DEFAULT ''` },
        { table: 'apify_task', column: 'crawler_id', sql: `ALTER TABLE apify_task ADD COLUMN crawler_id TEXT DEFAULT ''` },
        // 多解析任务：无默认值 → 存量行 NULL，由下方回填迁移写入 default 任务
        { table: 'apify_crawler', column: 'parse_tasks', sql: `ALTER TABLE apify_crawler ADD COLUMN parse_tasks TEXT` },
        // 政务平台：模板溯源 / 附件规则 / 质检阈值
        { table: 'apify_crawler', column: 'template_id', sql: `ALTER TABLE apify_crawler ADD COLUMN template_id TEXT NOT NULL DEFAULT ''` },
        { table: 'apify_crawler', column: 'attachment_rules', sql: `ALTER TABLE apify_crawler ADD COLUMN attachment_rules TEXT NOT NULL DEFAULT '[]'` },
        { table: 'apify_crawler', column: 'quality_thresholds', sql: `ALTER TABLE apify_crawler ADD COLUMN quality_thresholds TEXT NOT NULL DEFAULT '{}'` },
        // 招投标垂直：地区分组 + 附件大小上限
        { table: 'apify_crawler', column: 'region', sql: `ALTER TABLE apify_crawler ADD COLUMN region TEXT NOT NULL DEFAULT ''` },
        { table: 'apify_crawler', column: 'attachment_max_mb', sql: `ALTER TABLE apify_crawler ADD COLUMN attachment_max_mb INTEGER NOT NULL DEFAULT 200` },
        // 附件内容去重
        { table: 'apify_attachment', column: 'sha256', sql: `ALTER TABLE apify_attachment ADD COLUMN sha256 TEXT DEFAULT ''` },
      ];
      for (const m of ALTER_MIGRATIONS) {
        try {
          const res = await this.client.execute(
            `SELECT COUNT(*) AS c FROM pragma_table_info('${m.table}') WHERE name = '${m.column}'`,
          );
          if (Number(res.rows[0]?.c ?? 1) === 0) {
            await this.client.execute(m.sql);
            this.logger.log(`迁移: ${m.table} 补充列 ${m.column}`);
          }
        } catch {
          /* 表不存在或列已存在时忽略（与 MIGRATION_SQLS 同一容错策略） */
        }
      }
      // 回填存量 run 行的 updated_at（等价于创建时间）
      try {
        await this.client.execute(
          `UPDATE apify_run SET updated_at = created_at WHERE updated_at = ''`,
        );
      } catch {
        /* 表不存在时忽略 */
      }

      // 数据迁移：site 模式 Actor → 独立爬虫实体（幂等：apify_crawler 非空即跳过）
      try {
        const crawlerCount = await this.client.execute(
          'SELECT COUNT(*) AS c FROM apify_crawler',
        );
        if (Number(crawlerCount.rows[0]?.c ?? 0) === 0) {
          const siteRows = await this.client.execute(
            `SELECT id, name, description, http_template, status, created_by, created_at, updated_at
             FROM apify_actor WHERE http_template LIKE '%"mode":"site"%'`,
          );
          const siteIds: string[] = [];
          for (const row of siteRows.rows) {
            const r = row as Record<string, any>;
            const c = migrateSiteActorToCrawler({
              id: r.id, name: r.name, description: r.description ?? '',
              httpTemplate: r.http_template ?? '{}', status: r.status ?? 'active',
              createdBy: r.created_by ?? 'system', createdAt: r.created_at, updatedAt: r.updated_at ?? r.created_at,
            });
            await this.client.execute(
              `INSERT INTO apify_crawler (id, name, description, start_urls, allowed_domains, sitemap_url,
                respect_robots, per_host_delay_ms, max_concurrency, max_pages_per_run, refresh_interval_days,
                timeout_sec, retry_config, snapshot_policy, parse_rules, proxy_urls, browser_config, status,
                created_by, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                c.id, c.name, c.description, c.startUrls, c.allowedDomains, c.sitemapUrl,
                c.respectRobots, c.perHostDelayMs, c.maxConcurrency, c.maxPagesPerRun, c.refreshIntervalDays,
                c.timeoutSec, c.retryConfig, c.snapshotPolicy, c.parseRules, c.proxyUrls, c.browserConfig,
                c.status, c.createdBy, c.createdAt, c.updatedAt,
              ],
            );
            siteIds.push(c.id);
            this.logger.log(`迁移: site actor → crawler: ${c.id} (${c.name})`);
          }
          if (siteIds.length) {
            const placeholders = siteIds.map(() => '?').join(',');
            // 快照 / URL 队列回填 crawler_id（crawler.id 沿用 actor.id）
            await this.client.execute(
              `UPDATE apify_site_url SET crawler_id = site_id WHERE crawler_id = ''`,
            );
            await this.client.execute(
              `UPDATE apify_snapshot SET crawler_id = site_id WHERE crawler_id = ''`,
            );
            // run / dataset 归位（actor_id 置空，crawler_id 指向 crawler）
            await this.client.execute(
              `UPDATE apify_run SET crawler_id = actor_id, actor_id = '' WHERE crawler_id = '' AND actor_id IN (${placeholders})`,
              siteIds,
            );
            await this.client.execute(
              `UPDATE apify_dataset SET crawler_id = actor_id, actor_id = '' WHERE crawler_id = '' AND actor_id IN (${placeholders})`,
              siteIds,
            );
            // webhook 归位
            await this.client.execute(
              `UPDATE apify_webhook SET crawler_id = actor_id, actor_id = '' WHERE crawler_id = '' AND actor_id IN (${placeholders})`,
              siteIds,
            );
            // 清理孤儿数据（actor 本体将删除）
            for (const table of ['apify_actor_version', 'apify_issue', 'apify_review', 'apify_bookmark']) {
              await this.client.execute(
                `DELETE FROM ${table} WHERE actor_id IN (${placeholders})`,
                siteIds,
              );
            }
            // 删除旧 site actor（site-crawlee-main.js 由运行时重新生成，workspace 删除无碍）
            await this.client.execute(
              `DELETE FROM apify_actor WHERE id IN (${placeholders})`,
              siteIds,
            );
            this.logger.log(`迁移: 删除 ${siteIds.length} 个旧 site actor`);
          }
          // cheerio 遗留别名归一为 html
          await this.client.execute(
            `UPDATE apify_actor SET source_type = 'html' WHERE source_type = 'cheerio'`,
          );
        }
      } catch (error) {
        this.logger.warn(`site actor → crawler 迁移跳过: ${(error as Error)?.message ?? String(error)}`);
      }

      // 数据迁移：存量 parse_rules → parse_tasks 默认任务（幂等：parse_tasks 非空即跳过）
      // 无默认值列（存量 NULL）与空数组 `[]`（用户清空）区分：只有 NULL/'' 触发回填
      try {
        const rows = await this.client.execute(
          `SELECT id, parse_rules FROM apify_crawler WHERE parse_tasks IS NULL OR parse_tasks = ''`,
        );
        for (const row of rows.rows) {
          const r = row as Record<string, any>;
          let rules: unknown[] = [];
          try {
            const parsed = JSON.parse(String(r.parse_rules || '[]'));
            if (Array.isArray(parsed)) rules = parsed;
          } catch {
            /* 非法 JSON 按空规则处理 */
          }
          const task = buildDefaultParseTask(rules);
          await this.client.execute(
            `UPDATE apify_crawler SET parse_tasks = ?, updated_at = ? WHERE id = ?`,
            [JSON.stringify([task]), new Date().toISOString(), r.id],
          );
          this.logger.log(`迁移: crawler ${r.id} parse_rules → parse_tasks 默认任务`);
        }
      } catch (error) {
        this.logger.warn(`parse_rules → parse_tasks 迁移跳过: ${(error as Error)?.message ?? String(error)}`);
      }

      // 数据迁移：存量已解析快照回填 parse_state 的 default 任务（历史状态继承，避免惰性 pending 全量重扫）。
      // 幂等：INSERT OR IGNORE（id 确定性 = snapshotId:default）；新代码解析路径已写状态，同样被忽略
      try {
        const backfilled = await this.client.execute(
          `INSERT OR IGNORE INTO apify_parse_state
             (id, snapshot_id, task_id, crawler_id, status, dataset_id, dataset_item_id, error, created_at, updated_at)
           SELECT id || ':default', id, 'default', COALESCE(crawler_id, ''), parse_status,
                  COALESCE(dataset_id, ''), COALESCE(dataset_item_id, ''), COALESCE(parse_error, ''),
                  created_at, updated_at
           FROM apify_snapshot WHERE parse_status != 'pending'`,
        );
        if (Number(backfilled.rowsAffected ?? 0) > 0) {
          this.logger.log(`迁移: 快照历史解析状态回填 parse_state 共 ${backfilled.rowsAffected} 行`);
        }
      } catch (error) {
        this.logger.warn(`parse_state 历史状态回填跳过: ${(error as Error)?.message ?? String(error)}`);
      }

      // 数据迁移：招投标垂直回填（幂等：template_id/region 均为空才写入）
      try {
        const n = await backfillTenderTemplate(this.client);
        if (n > 0) this.logger.log(`迁移: 招投标垂直回填 ${n} 个爬虫 (template_id=tender)`);
      } catch (error) {
        this.logger.warn(`招投标垂直回填跳过: ${(error as Error)?.message ?? String(error)}`);
      }

      this.logger.log('数据库初始化完成');
    } catch (error) {
      this.logger.error('数据库初始化失败', error);
      this.initPromise = null;
      throw error;
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      try {
        this.client.close();
      } catch {
        // 忽略关闭错误
      }
    }
  }
}
