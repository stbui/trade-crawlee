/**
 * Actor 领域服务
 *
 * 职责：Actor CRUD / 版本管理 / 构建 / 工作区
 */

import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count, sql } from 'drizzle-orm';

import {
  apifyActorTable, apifyActorVersionTable, apifyRunTable,
} from '../database/schema';
import { uid, now, safeJson } from '../common/utils';
import { WorkspaceService } from '../workspace/workspace.service';


// ==================== 类型定义 ====================

export interface AuthUser { userId: string; role: string; username?: string; }
export interface UserFilter { userId: string; role: string; }

export interface ActorResult {
  id: string; name: string; description: string; tags: string[];
  category: string; icon: string; inputSchema: Record<string, unknown>;
  datasetSchema?: Record<string, unknown>; outputSchema?: Record<string, unknown>;
  runConfig: any; sourceType: string; sourceCode: string; httpTemplate: any;
  status: string; version: number; defaultDatasetId: string; defaultKvStoreId: string;
  defaultRequestQueueId: string; isPublic: boolean; totalRuns: number;
  lastRunAt: string; lastRunStatus: string; createdBy: string; createdAt: string; updatedAt: string;
}

export type CreateActorInput = Partial<Omit<ActorResult, 'id' | 'createdAt' | 'updatedAt'>> & { id?: string; name?: string };
export type UpdateActorInput = Partial<Omit<ActorResult, 'id' | 'createdAt' | 'updatedAt'>>;

export interface VersionResult { id: number; actor_id: string; version: number; source_code: string | null; input_schema: string | null; run_config: string | null; http_template: string | null; change_note: string | null; created_at: string; }

const DEFAULT_RUN_CONFIG = { timeoutSec: 300, maxRetries: 3, retryIntervalMs: 5000, maxConcurrency: 1, memoryLimitMb: 512 };

@Injectable()
export class ActorService {
  private readonly logger = new Logger(ActorService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly workspaceService: WorkspaceService,
  ) {}

  static ACTOR_TEMPLATES: any[] = [
    {
      id: 'generic-crawlee-scraper',
      name: 'Crawlee 爬虫',
      description: '使用 Crawlee 框架构建网页爬虫。自动管理请求队列和并发控制，支持多页面采集、数据提取、断点续采。',
      icon: 'ClusterOutlined',
      category: 'scraper',
      sourceType: 'crawlee',
      sourceCode: 'import { CheerioCrawler } from \'crawlee\';\n\nconst { startUrls } = context.input;\nconst crawler = new CheerioCrawler({\n  maxRequestsPerCrawl: 10,\n  async requestHandler({ request, $, log }) {\n    const title = $(\'title\').text();\n    await context.run.pushData({ url: request.url, title });\n  }\n});\nawait crawler.run(startUrls || [\'https://example.com\']);\nreturn { success: true };',
      inputSchema: {
        title: 'Crawlee 爬虫配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          startUrls: {
            title: '起始 URL',
            type: 'array',
            description: '爬虫开始的 URL 列表',
            items: { type: 'string', default: 'https://example.com' },
            default: ['https://example.com'],
          },
          maxRequests: {
            title: '最大请求数',
            type: 'integer',
            default: 10,
            minimum: 1,
            maximum: 1000,
          },
        },
        required: ['startUrls'],
      },
      httpTemplate: {
        mode: 'crawlee',
        method: 'GET',
        timeoutSec: 60,
        retryCount: 3,
        authType: 'none',
        responseFormat: 'json',
        paginationEnabled: false,
        maxPages: 1,
        maxItems: 100,
        requestDelayMs: 1000,
        saveRaw: false,
        headers: [],
      },
      runConfig: {
        timeoutSec: 600,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 1,
        memoryLimitMb: 512,
      },
      status: 'active',
      isPublic: true,
    },
  ];

  // ==================== CRUD ====================

  async getActorList(filter?: { status?: string; category?: string; search?: string; offset?: number; limit?: number; userFilter?: UserFilter }): Promise<ActorResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyActorTable).$dynamic();
    const conditions: any[] = [];
    if (filter?.status) conditions.push(eq(apifyActorTable.status, filter.status));
    if (filter?.category) conditions.push(eq(apifyActorTable.category, filter.category));
    if (filter?.search) conditions.push(sql`(LOWER(name) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(description) LIKE ${`%${filter.search.toLowerCase()}%`})`);
    if (conditions.length > 0) query = query.where(and(...conditions));
    query = query.orderBy(desc(apifyActorTable.updated_at));
    if (filter?.limit) query = query.limit(filter.limit).offset(filter?.offset ?? 0);
    const rows = await query.execute();
    return rows.map((r) => this.mapActor(r));
  }

  async getActorCount(filter?: { search?: string; userFilter?: UserFilter }): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (filter?.search) conditions.push(sql`(LOWER(name) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(description) LIKE ${`%${filter.search.toLowerCase()}%`})`);
    let query = drizzle.select({ count: count() }).from(apifyActorTable).$dynamic();
    if (conditions.length > 0) query = query.where(and(...conditions));
    const result = await query.execute();
    return result[0]?.count ?? 0;
  }

  async getActorById(id: string, userFilter?: UserFilter): Promise<ActorResult | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyActorTable).where(eq(apifyActorTable.id, id)).execute();
    if (!rows[0]) return null;
    return this.mapActor(rows[0]);
  }

  async createActor(data: CreateActorInput, userId?: string): Promise<ActorResult> {
    const drizzle = await this.db.getDb();
    const id = data.id ?? uid();
    const ts = now();
    await drizzle.insert(apifyActorTable).values({
      id, name: data.name ?? '', description: data.description ?? '',
      tags: data.tags ? JSON.stringify(data.tags) : '[]', category: data.category ?? 'custom', icon: data.icon ?? '',
      input_schema: data.inputSchema ? JSON.stringify(data.inputSchema) : '{}',
      dataset_schema: data.datasetSchema ? JSON.stringify(data.datasetSchema) : '{}',
      output_schema: data.outputSchema ? JSON.stringify(data.outputSchema) : '{}',
      run_config: data.runConfig ? JSON.stringify(data.runConfig) : JSON.stringify(DEFAULT_RUN_CONFIG),
      source_type: data.sourceType ?? 'script',
      // source_code 字段不再使用，源码以 data/actors/<id>/ 文件系统为准
      http_template: data.httpTemplate ? JSON.stringify(data.httpTemplate) : '{}',
      status: data.status ?? 'draft', version: data.version ?? 1,
      default_dataset_id: data.defaultDatasetId ?? '', default_kv_store_id: data.defaultKvStoreId ?? '',
      default_request_queue_id: data.defaultRequestQueueId ?? '',
      is_public: data.isPublic ? 1 : 0, total_runs: data.totalRuns ?? 0,
      last_run_at: data.lastRunAt ?? '', last_run_status: data.lastRunStatus ?? '',
      created_by: data.createdBy ?? userId ?? '', created_at: ts, updated_at: ts,
    }).execute();

    // 初始化文件工作区（创建目录 + 模板 main.js + SDK）
    await this.workspaceService.initActorWorkspace(id, data.name || '', data.inputSchema).catch((err: any) => {
      this.logger.warn(`Actor 工作区初始化失败: id=${id}, ${err?.message ?? ''}`);
    });

    return (await this.getActorById(id))!;
  }

  async updateActor(id: string, data: UpdateActorInput, userFilter?: UserFilter): Promise<ActorResult | null> {
    const drizzle = await this.db.getDb();
    if (userFilter) { const current = await this.getActorById(id, userFilter); if (!current) return null; }
    const values: Record<string, unknown> = { updated_at: now() };
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;
    if (data.tags !== undefined) values.tags = JSON.stringify(data.tags);
    if (data.category !== undefined) values.category = data.category;
    if (data.icon !== undefined) values.icon = data.icon;
    if (data.inputSchema !== undefined) values.input_schema = JSON.stringify(data.inputSchema);
    if (data.datasetSchema !== undefined) values.dataset_schema = JSON.stringify(data.datasetSchema);
    if (data.outputSchema !== undefined) values.output_schema = JSON.stringify(data.outputSchema);
    if (data.runConfig !== undefined) values.run_config = JSON.stringify(data.runConfig);
    if (data.sourceType !== undefined) values.source_type = data.sourceType;
    // source_code 不再写入数据库，源码以文件系统为准
    if (data.httpTemplate !== undefined) values.http_template = JSON.stringify(data.httpTemplate);
    if (data.status !== undefined) values.status = data.status;
    if (data.version !== undefined) values.version = data.version;
    if (data.defaultDatasetId !== undefined) values.default_dataset_id = data.defaultDatasetId;
    if (data.defaultKvStoreId !== undefined) values.default_kv_store_id = data.defaultKvStoreId;
    if (data.defaultRequestQueueId !== undefined) values.default_request_queue_id = data.defaultRequestQueueId;
    if (data.isPublic !== undefined) values.is_public = data.isPublic ? 1 : 0;
    if (data.createdBy !== undefined) values.created_by = data.createdBy;

    // 配置变更（非源码）时创建版本快照
    const hasConfigChange = data.inputSchema !== undefined || data.runConfig !== undefined || data.httpTemplate !== undefined;
    if (hasConfigChange) {
      const current = await this.getActorById(id);
      if (current) {
        const newVersion = (current.version || 0) + 1;
        values.version = newVersion;
        await drizzle.insert(apifyActorVersionTable).values({
          actor_id: id, version: newVersion,
          source_code: '',  // 源码以文件系统为准
          input_schema: JSON.stringify(data.inputSchema !== undefined ? data.inputSchema : current.inputSchema || {}),
          run_config: JSON.stringify(data.runConfig !== undefined ? data.runConfig : current.runConfig || {}),
          http_template: JSON.stringify(data.httpTemplate !== undefined ? data.httpTemplate : current.httpTemplate || {}),
          change_note: '配置更新', created_at: now(),
        }).execute().catch((err: any) => { this.logger.warn(`版本快照保存失败: actorId=${id}, ${err?.message ?? ''}`); });
      }
    }
    await drizzle.update(apifyActorTable).set(values).where(eq(apifyActorTable.id, id)).execute();
    return this.getActorById(id);
  }

  async deleteActor(id: string, userFilter?: UserFilter): Promise<boolean> {
    const drizzle = await this.db.getDb();
    if (userFilter) { const current = await this.getActorById(id, userFilter); if (!current) return false; }
    await drizzle.delete(apifyActorTable).where(eq(apifyActorTable.id, id)).execute();
    // 删除文件工作区
    this.workspaceService.cleanupWorkspace(id).catch((err: any) => {
      this.logger.warn(`工作区清理失败: actorId=${id}, ${err?.message ?? ''}`);
    });
    return true;
  }

  // ==================== Versions ====================

  async getActorVersions(id: string, opts?: { offset?: number; limit?: number }): Promise<VersionResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyActorVersionTable).where(eq(apifyActorVersionTable.actor_id, id)).orderBy(desc(apifyActorVersionTable.version)).$dynamic();
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    return query.execute();
  }

  async getActorVersionCount(id: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .select({ count: count() })
      .from(apifyActorVersionTable)
      .where(eq(apifyActorVersionTable.actor_id, id))
      .execute();
    return result[0]?.count ?? 0;
  }

  async rollbackActorVersion(id: string, version: number): Promise<ActorResult | null> {
    const drizzle = await this.db.getDb();
    const versions = await drizzle.select().from(apifyActorVersionTable).where(and(eq(apifyActorVersionTable.actor_id, id), eq(apifyActorVersionTable.version, version))).execute();
    if (versions.length === 0) return null;
    const v = versions[0];
    // 回滚配置（源码以文件系统为准，不回滚）
    return this.updateActor(id, { inputSchema: safeJson(v.input_schema, {}), runConfig: safeJson(v.run_config, {}), httpTemplate: safeJson(v.http_template, {}) });
  }

  async deleteActorVersion(id: string, version: number): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyActorVersionTable).where(and(eq(apifyActorVersionTable.actor_id, id), eq(apifyActorVersionTable.version, version))).execute();
    return true;
  }

  // ==================== Build ====================

  async buildActor(id: string, opts?: any): Promise<any> {
    this.logger.log(`构建 Actor: ${id}`);
    const actor = await this.getActorById(id);
    if (!actor) throw new NotFoundException('Actor 不存在');

    // 从文件系统读取源码
    const sourceCode = await this.workspaceService.readFile(id, 'src/main.js');
    if (!sourceCode) throw new BadRequestException('源代码为空（src/main.js 不存在），无法构建');

    // 确保工作区文件完整
    await this.workspaceService.ensureWorkspace(id);
    await this.workspaceService.syncSdk(id);

    const { execSync } = await import('child_process');
    const path = await import('path');
    const root = await this.workspaceService.getWorkspacePath(id);
    let installError: string | undefined;
    const pkgPath = path.join(root, 'package.json');
    try {
      const fs = await import('fs');
      if (fs.existsSync(pkgPath)) {
        this.logger.log(`安装依赖: ${root}`);
        execSync('npm install --production --no-fund --no-audit', { cwd: root, stdio: 'pipe', timeout: 120_000 });
        this.logger.log(`依赖安装完成`);
      }
    } catch (err: any) { installError = `依赖安装失败: ${err.message}`; this.logger.warn(installError); }

    const newVersion = (actor.version || 0) + 1;
    const drizzle = await this.db.getDb();
    const ts = now();
    const changeNote = installError ? `构建完成 (依赖警告: ${installError})` : '构建成功';
    await drizzle.update(apifyActorTable).set({ version: newVersion, status: 'active', updated_at: ts }).where(eq(apifyActorTable.id, id)).execute();
    await drizzle.insert(apifyActorVersionTable).values({
      actor_id: id, version: newVersion,
      source_code: '',  // 源码以文件系统为准
      input_schema: JSON.stringify(actor.inputSchema || {}), run_config: JSON.stringify(actor.runConfig || {}),
      http_template: JSON.stringify(actor.httpTemplate || {}), change_note: changeNote, created_at: ts,
    }).execute().catch((err: any) => { this.logger.warn(`构建版本快照保存失败: actorId=${id}, ${err?.message ?? ''}`); });
    return { success: true, error: installError, version: newVersion, imageName: undefined };
  }

  // ==================== Stats ====================

  async getActorStats(id: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const runs = await drizzle.select().from(apifyRunTable).where(eq(apifyRunTable.actor_id, id)).orderBy(desc(apifyRunTable.created_at)).limit(1).execute();
    return { runs: 0, avgDuration: 0, lastRun: runs[0] ? { status: runs[0].status, createdAt: runs[0].created_at } : null };
  }

  private mapActor(r: typeof apifyActorTable.$inferSelect): ActorResult {
    return {
      id: r.id, name: r.name ?? '', description: r.description ?? '', tags: safeJson(r.tags, []),
      category: r.category, icon: r.icon ?? '', inputSchema: safeJson(r.input_schema, {}),
      datasetSchema: safeJson(r.dataset_schema, {}), outputSchema: safeJson(r.output_schema, {}),
      runConfig: safeJson(r.run_config, { ...DEFAULT_RUN_CONFIG }), sourceType: r.source_type,
      sourceCode: '',  // 源码以文件系统为准，不再存数据库
      httpTemplate: safeJson(r.http_template, {}), status: r.status,
      version: r.version ?? 1, defaultDatasetId: r.default_dataset_id ?? '', defaultKvStoreId: r.default_kv_store_id ?? '',
      defaultRequestQueueId: r.default_request_queue_id ?? '', isPublic: r.is_public === 1,
      totalRuns: r.total_runs ?? 0, lastRunAt: r.last_run_at ?? '', lastRunStatus: r.last_run_status ?? '',
      createdBy: r.created_by ?? '', createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '',
    };
  }
}
