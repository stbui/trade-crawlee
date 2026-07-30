/**
 * 系统设置服务
 *
 * 职责：读写系统级配置项（工作区目录、SDK 路径等），
 *       配置存储在 kv 表中，支持 DB → 环境变量 → 默认值 三级回退。
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { resolve } from 'node:path';

const WORKSPACE_DIR_KEY = 'sys:workspace_dir';
const SDK_PATH_KEY = 'sys:sdk_path';

/** 默认值（与 workspace.service.ts 保持一致） */
const DEFAULT_WORKSPACE_DIR = process.env.APIFY_WORKSPACE_DIR || resolve(process.cwd(), 'data/actors');
const DEFAULT_SDK_PATH = process.env.APIFY_SDK_PATH || resolve(process.cwd(), 'data/actors/sdk/actor-kit.mjs');

export interface WorkspaceConfig {
  workspaceDir: string;
  sdkPath: string;
}

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 获取工作区配置（DB → 环境变量 → 空） */
  async getWorkspaceConfig(): Promise<WorkspaceConfig> {
    const client = await this.db.getRawClient();
    const rows = await client.execute({
      sql: 'SELECT key, value FROM kv WHERE key IN (?, ?)',
      args: [WORKSPACE_DIR_KEY, SDK_PATH_KEY],
    });

    const map = new Map<string, string>();
    for (const row of rows.rows) {
      map.set(row.key as string, row.value as string);
    }

    return {
      workspaceDir: (map.get(WORKSPACE_DIR_KEY) || DEFAULT_WORKSPACE_DIR || ''),
      sdkPath: (map.get(SDK_PATH_KEY) || DEFAULT_SDK_PATH || ''),
    };
  }

  /** 更新工作区配置 */
  async updateWorkspaceConfig(config: WorkspaceConfig): Promise<WorkspaceConfig> {
    const client = await this.db.getRawClient();
    const now = Math.floor(Date.now() / 1000);

    const upsertSql = 'INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES (?, ?, ?)';
    await client.execute({
      sql: upsertSql,
      args: [WORKSPACE_DIR_KEY, config.workspaceDir || '', now],
    });
    await client.execute({
      sql: upsertSql,
      args: [SDK_PATH_KEY, config.sdkPath || '', now],
    });

    this.logger.log(`工作区配置已更新: workspaceDir=${config.workspaceDir}, sdkPath=${config.sdkPath}`);
    return config;
  }

  /** 从 DB 读取单个配置（供 WorkspaceService 直接调用） */
  async getDbConfig(key: string): Promise<string | null> {
    const client = await this.db.getRawClient();
    const row = await client.execute({
      sql: 'SELECT value FROM kv WHERE key = ?',
      args: [key],
    });
    const val = row.rows[0]?.value as string | undefined;
    return val || null;
  }
}
