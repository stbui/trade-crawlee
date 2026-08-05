import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { drizzle, LibSQLDatabase } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client';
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
      // 本地模式设置 WAL 和同步模式
      if (!isTurso) {
        await this.client.execute('PRAGMA journal_mode = WAL');
        await this.client.execute('PRAGMA synchronous = FULL');
      }

      // Apify 核心表
      const TABLE_SQLS = [
        `CREATE TABLE IF NOT EXISTS apify_actor (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', category TEXT NOT NULL DEFAULT 'custom', icon TEXT DEFAULT '', input_schema TEXT NOT NULL DEFAULT '{}', dataset_schema TEXT DEFAULT '{}', output_schema TEXT DEFAULT '{}', run_config TEXT NOT NULL DEFAULT '{}', source_type TEXT NOT NULL DEFAULT 'script', source_code TEXT DEFAULT '', http_template TEXT DEFAULT '{}', status TEXT NOT NULL DEFAULT 'draft', version INTEGER NOT NULL DEFAULT 1, default_dataset_id TEXT DEFAULT '', default_kv_store_id TEXT DEFAULT '', default_request_queue_id TEXT DEFAULT '', is_public INTEGER NOT NULL DEFAULT 0, total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_by TEXT DEFAULT 'system', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_run (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, task_id TEXT DEFAULT '', run_number INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending', trigger_type TEXT NOT NULL DEFAULT 'manual', input TEXT DEFAULT '{}', output TEXT DEFAULT '{}', started_at TEXT DEFAULT '', finished_at TEXT DEFAULT '', duration_ms INTEGER DEFAULT 0, run_time_secs REAL DEFAULT 0, memory_mb REAL DEFAULT 0, items_count INTEGER DEFAULT 0, requests_count INTEGER DEFAULT 0, retry_count INTEGER DEFAULT 0, dataset_id TEXT DEFAULT '', kv_store_id TEXT DEFAULT '', request_queue_id TEXT DEFAULT '', error TEXT DEFAULT '', status_message TEXT DEFAULT '', user_id TEXT DEFAULT '', config_snapshot TEXT DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,

        `CREATE TABLE IF NOT EXISTS apify_dataset (id TEXT PRIMARY KEY, name TEXT DEFAULT '', actor_id TEXT NOT NULL, run_id TEXT DEFAULT '', item_count INTEGER DEFAULT 0, cleaned INTEGER DEFAULT 0, created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_request_queue (id TEXT PRIMARY KEY, name TEXT DEFAULT '', actor_id TEXT NOT NULL, run_id TEXT DEFAULT '', total_request_count INTEGER DEFAULT 0, handled_request_count INTEGER DEFAULT 0, pending_request_count INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_bookmark (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT NOT NULL, created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_api_token (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', token TEXT NOT NULL, user_id TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '*', status TEXT NOT NULL DEFAULT 'NORMAL', last_used_at TEXT DEFAULT '', expires_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // Apify 增强表
        `CREATE TABLE IF NOT EXISTS apify_actor_version (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT NOT NULL, version INTEGER NOT NULL, source_code TEXT DEFAULT '', input_schema TEXT DEFAULT '{}', run_config TEXT DEFAULT '{}', http_template TEXT DEFAULT '{}', change_note TEXT DEFAULT '', created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_run_log (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'info', message TEXT NOT NULL, detail TEXT DEFAULT '{}', timestamp TEXT NOT NULL, created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_dataset_item (id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', "index" INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_kv_store (id TEXT NOT NULL, name TEXT NOT NULL, actor_id TEXT DEFAULT '', key TEXT NOT NULL, value TEXT NOT NULL DEFAULT '', content_type TEXT DEFAULT 'json', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (id, key))`,

        `CREATE TABLE IF NOT EXISTS apify_task (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT '', input TEXT DEFAULT '{}', schedule_id TEXT DEFAULT '', is_public INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL DEFAULT '', total_runs INTEGER NOT NULL DEFAULT 0, last_run_at TEXT DEFAULT '', last_run_status TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_issue (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', severity TEXT NOT NULL DEFAULT 'medium', reporter TEXT DEFAULT 'system', description TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_review (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, author TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 5, text TEXT DEFAULT '', helpful_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_schedule (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '', cron_expression TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT 'UTC', is_enabled INTEGER NOT NULL DEFAULT 1, is_exclusive INTEGER NOT NULL DEFAULT 0, actions TEXT DEFAULT '[]', last_run_at TEXT DEFAULT '', next_run_at TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        `CREATE TABLE IF NOT EXISTS apify_webhook (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', actor_id TEXT NOT NULL DEFAULT '', event_type TEXT NOT NULL DEFAULT 'RUN.FINISHED', request_url TEXT NOT NULL DEFAULT '', request_method TEXT NOT NULL DEFAULT 'POST', request_headers TEXT DEFAULT '{}', request_body TEXT DEFAULT '', is_enabled INTEGER NOT NULL DEFAULT 1, last_called_at TEXT DEFAULT '', call_count INTEGER NOT NULL DEFAULT 0, last_status TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // request_queue_item 表（主后端 database.service.ts 中缺失此表的 CREATE，这里补上）
        `CREATE TABLE IF NOT EXISTS apify_request_queue_item (id TEXT PRIMARY KEY, queue_id TEXT NOT NULL, url TEXT NOT NULL, unique_key TEXT NOT NULL, method TEXT DEFAULT 'GET', headers TEXT DEFAULT '{}', payload TEXT DEFAULT '', priority INTEGER DEFAULT 0, status TEXT DEFAULT 'pending', retry_count INTEGER DEFAULT 0, max_retries INTEGER DEFAULT 3, error TEXT DEFAULT '', handled_at TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // kv 表（用于通知偏好存储）
        `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')))`,

        // 审计日志（配置变更留痕）
        `CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, entity_type TEXT NOT NULL DEFAULT '', entity_id TEXT DEFAULT '', detail TEXT DEFAULT '{}', ip TEXT DEFAULT '', created_at TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log (entity_type, entity_id)`,
        `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at)`,

        // 整站采集：URL Frontier（跨 run 持久化）
        `CREATE TABLE IF NOT EXISTS apify_site_url (id TEXT PRIMARY KEY, site_id TEXT NOT NULL, url TEXT NOT NULL, url_normalized TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', depth INTEGER NOT NULL DEFAULT 0, priority INTEGER NOT NULL DEFAULT 0, referrer TEXT DEFAULT '', redirect_to TEXT DEFAULT '', last_sha256 TEXT DEFAULT '', last_fetched_at TEXT DEFAULT '', next_fetch_at TEXT DEFAULT '', retry_count INTEGER NOT NULL DEFAULT 0, max_retries INTEGER NOT NULL DEFAULT 3, error TEXT DEFAULT '', discovered_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

        // 整站采集：快照索引（文件在 data/snapshots/）
        `CREATE TABLE IF NOT EXISTS apify_snapshot (id TEXT PRIMARY KEY, site_id TEXT NOT NULL, url_id TEXT DEFAULT '', url TEXT NOT NULL, final_url TEXT DEFAULT '', status_code INTEGER NOT NULL DEFAULT 0, mime_type TEXT DEFAULT '', charset TEXT DEFAULT '', sha256 TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, gz_size INTEGER NOT NULL DEFAULT 0, stored_path TEXT NOT NULL, response_headers TEXT DEFAULT '{}', fetched_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, parse_status TEXT NOT NULL DEFAULT 'pending', parse_error TEXT DEFAULT '', parsed_at TEXT DEFAULT '', dataset_id TEXT DEFAULT '', dataset_item_id TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT '')`,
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
        // apify_run
        `CREATE INDEX IF NOT EXISTS idx_apify_run_actor ON apify_run (actor_id)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_status ON apify_run (status)`,
        `CREATE INDEX IF NOT EXISTS idx_apify_run_created ON apify_run (created_at)`,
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
