/**
 * 工作区服务
 *
 * 职责：Actor 工作区完整管理（目录管理、路径安全、文件 CRUD、目录树）
 *
 * 源码以文件系统 data/actors/<id>/ 为唯一来源，数据库只存元数据。
 */
import { Injectable, Logger } from '@nestjs/common';
import {
  mkdir, writeFile, access, copyFile, readdir, readFile, stat, rm,
} from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { DatabaseService } from '../database/database.service';

/** 默认 Actor 源码模板 */
const DEFAULT_MAIN_JS_TEMPLATE = `/**
 * {name} — Actor 主入口
 *
 * 两种编写方式：
 *
 * 1. ActorKit SDK（轻量，HTTP 请求 + RequestQueue + BasicCrawler）:
 *    import { ActorKit } from '../sdk/actor-kit.mjs';
 *    await ActorKit.main(async () => {
 *      const input = ActorKit.getInput();
 *      await ActorKit.pushData(result);
 *    });
 *
 * 2. Crawlee 框架（完整能力：CheerioCrawler/PlaywrightCrawler、请求队列、会话池、重试）:
 *    import { ActorKit } from '../sdk/actor-kit.mjs';
 *    import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
 *
 *    const { CheerioCrawler, RequestQueue, Dataset, KeyValueStore, log } = await setupCrawlee();
 *    await ActorKit.main(async () => {
 *      const input = ActorKit.getInput();
 *      const queue = await RequestQueue.open();              // → 宿主请求队列
 *      await queue.addRequests((input.startUrls || []).map((url) => ({ url })));
 *      const crawler = new CheerioCrawler({
 *        requestQueue: queue,
 *        async requestHandler({ request, $ }) {
 *          await Dataset.pushData({ url: request.url, title: $('title').text().trim() });  // → 宿主数据集
 *        },
 *      });
 *      await crawler.run();
 *      await ActorKit.exit({ items: (await (await Dataset.open()).getInfo())?.itemCount ?? 0 });
 *    });
 */
import { ActorKit } from '../sdk/actor-kit.mjs';

await ActorKit.main(async () => {
  const input = ActorKit.getInput();
  ActorKit.log.info('Actor 启动，输入: %j', input);

  // TODO: 在此编写采集/处理逻辑（可参考上方 Crawlee 示例）

  ActorKit.log.info('Actor 执行完成');
});
`;

/** kv 表配置键名 */
const DB_KEY_WORKSPACE_DIR = 'sys:workspace_dir';
const DB_KEY_SDK_PATH = 'sys:sdk_path';

/** SDK 源路径默认值 */
const DEFAULT_SDK_SOURCE = resolve(process.cwd(), 'data/actors/sdk/actor-kit.mjs');

@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);

  static BLOCKED_WORKSPACE_FILES = new Set(['_runner.mjs', '_runner.js', 'node_modules']);

  constructor(private readonly db: DatabaseService) {}

  // ==================== 路径与目录 ====================

  /** 获取工作区根路径（data/actors/<id>/） */
  async getWorkspacePath(id: string): Promise<string> {
    const base = await this.resolveWorkspaceDir();
    return join(base, id);
  }

  /** 解析工作区根目录：DB → 环境变量 → 默认值 */
  private async resolveWorkspaceDir(): Promise<string> {
    try {
      const client = await this.db.getRawClient();
      const row = await client.execute({
        sql: 'SELECT value FROM kv WHERE key = ?',
        args: [DB_KEY_WORKSPACE_DIR],
      });
      const dbVal = row.rows[0]?.value as string | undefined;
      if (dbVal) return dbVal;
    } catch { /* 忽略 DB 错误，回退到下级 */ }
    return process.env.APIFY_WORKSPACE_DIR || resolve(process.cwd(), 'data/actors');
  }

  /** 解析 SDK 源路径：DB → 环境变量 → 默认值 */
  private async resolveSdkSource(): Promise<string> {
    try {
      const client = await this.db.getRawClient();
      const row = await client.execute({
        sql: 'SELECT value FROM kv WHERE key = ?',
        args: [DB_KEY_SDK_PATH],
      });
      const dbVal = row.rows[0]?.value as string | undefined;
      if (dbVal) return dbVal;
    } catch { /* 忽略 DB 错误，回退到下级 */ }
    return process.env.APIFY_SDK_PATH || DEFAULT_SDK_SOURCE;
  }

  /** 确保工作区目录结构存在 */
  async ensureWorkspace(id: string): Promise<boolean> {
    const root = await this.getWorkspacePath(id);
    try {
      await mkdir(join(root, 'src'), { recursive: true });
      await mkdir(join(root, '.actor'), { recursive: true });
      return true;
    } catch (err) {
      this.logger.warn(`创建工作区失败: ${(err as Error).message}`);
      return false;
    }
  }

  /** 初始化 Actor 工作区：创建目录、模板文件、同步 SDK */
  async initActorWorkspace(id: string, name: string, inputSchema?: any): Promise<boolean> {
    const ok = await this.ensureWorkspace(id);
    if (!ok) return false;

    const root = await this.getWorkspacePath(id);

    try {
      // 创建 src/main.js 模板
      const mainJs = DEFAULT_MAIN_JS_TEMPLATE.replace(/\{name\}/g, name || '未命名');
      await writeFile(join(root, 'src', 'main.js'), mainJs, 'utf-8');

      // 创建 .actor/input_schema.json
      const schema = inputSchema || {
        title: `${name} 输入配置`,
        type: 'object',
        schemaVersion: 1,
        properties: {},
      };
      await writeFile(join(root, '.actor', 'input_schema.json'), JSON.stringify(schema, null, 2), 'utf-8');

      // 同步 SDK
      await this.syncSdk(id);

      return true;
    } catch (err) {
      this.logger.warn(`Actor 工作区初始化失败: ${(err as Error).message}`);
      return false;
    }
  }

  /** 同步 SDK 到 Actor 工作区（actor-kit.mjs + crawlee-adapter.mjs） */
  async syncSdk(id: string): Promise<boolean> {
    const sdkSource = await this.resolveSdkSource();
    const sdkTargetDir = join(await this.getWorkspacePath(id), 'sdk');
    try {
      await mkdir(sdkTargetDir, { recursive: true });

      // actor-kit.mjs：源路径可配置（DB 键 sys:sdk_path / 环境变量 APIFY_SDK_PATH）
      let ok = false;
      try {
        await access(sdkSource);
        await copyFile(sdkSource, join(sdkTargetDir, 'actor-kit.mjs'));
        ok = true;
      } catch {
        this.logger.warn(`SDK 同步失败: 源 ${sdkSource} 不可用`);
      }

      // crawlee-adapter.mjs：与 actor-kit.mjs 同目录（默认 data/actors/sdk/）
      const adapterSource = join(dirname(sdkSource), 'crawlee-adapter.mjs');
      try {
        await access(adapterSource);
        await copyFile(adapterSource, join(sdkTargetDir, 'crawlee-adapter.mjs'));
      } catch {
        this.logger.warn(`SDK 同步失败: crawlee-adapter.mjs 不可用`);
      }

      return ok;
    } catch {
      this.logger.warn(`SDK 同步失败: 目标目录不可用`);
      return false;
    }
  }

  /** 路径安全校验：禁止穿越、空段、相对路径 */
  private static resolveSecurePath(root: string, filePath: string): string {
    const sep = '/';
    const parts = filePath.replace(/^\/+/, '').split(sep);
    const resolved: string[] = [];
    for (const part of parts) {
      if (part === '..' || part === '.' || !part) throw new Error('路径越权：禁止使用相对路径或空路径段');
      resolved.push(part);
    }
    const fullPath = resolve(join(root, ...resolved));
    if (!fullPath.startsWith(root + '/')) throw new Error('路径越权：目标路径超出工作区范围');
    return fullPath;
  }

  /** 删除工作区 */
  async cleanupWorkspace(id: string): Promise<boolean> {
    try {
      await rm(await this.getWorkspacePath(id), { recursive: true, force: true });
      return true;
    } catch (err) {
      this.logger.warn(`工作区清理失败: ${(err as Error).message}`);
      return false;
    }
  }

  // ==================== 文件 CRUD（带路径校验） ====================

  /** 读取工作区文件，文件不存在时返回空字符串 */
  async readFile(id: string, filePath: string): Promise<string> {
    const root = await this.getWorkspacePath(id);
    const fullPath = WorkspaceService.resolveSecurePath(root, filePath);
    await this.ensureWorkspace(id);
    try {
      return await readFile(fullPath, 'utf-8');
    } catch {
      return '';
    }
  }

  /** 写入文件或创建目录 */
  async writeFile(id: string, filePath: string, content: string, isDirectory?: boolean): Promise<void> {
    const root = await this.getWorkspacePath(id);
    const fullPath = WorkspaceService.resolveSecurePath(root, filePath);
    if (isDirectory) {
      await mkdir(fullPath, { recursive: true });
    } else {
      await mkdir(join(fullPath, '..'), { recursive: true });
      if (content.length > 5 * 1024 * 1024) throw new Error('文件大小超过限制 (5MB)');
      await writeFile(fullPath, content, 'utf-8');
    }
  }

  /** 删除文件或目录 */
  async deleteFile(id: string, filePath: string): Promise<void> {
    const root = await this.getWorkspacePath(id);
    const fullPath = WorkspaceService.resolveSecurePath(root, filePath);
    await rm(fullPath, { recursive: true, force: true });
  }

  // ==================== 目录树 ====================

  /** 获取工作区目录树 */
  async getTree(id: string): Promise<any[]> {
    const root = await this.getWorkspacePath(id);
    const buildTree = async (dir: string): Promise<any[]> => {
      const entries: any[] = [];
      try {
        const names = await readdir(dir, { withFileTypes: true });
        for (const name of names.sort((a: any, b: any) => {
          if (a.isDirectory() && !b.isDirectory()) return -1;
          if (!a.isDirectory() && b.isDirectory()) return 1;
          return a.name.localeCompare(b.name);
        })) {
          const fullPath = join(dir, name.name);
          if (name.name.startsWith('.') && name.name !== '.actor') continue;
          if (name.name === 'node_modules' || name.name === '_runner.mjs') continue;
          const relativePath = resolve(root).length > 0 ? fullPath.slice(resolve(root).length + 1) : name.name;
          if (name.isDirectory()) {
            entries.push({ name: name.name, path: relativePath, type: 'directory', children: await buildTree(fullPath) });
          } else {
            entries.push({ name: name.name, path: relativePath, type: 'file' });
          }
        }
      } catch { /* ignore */ }
      return entries;
    };
    await this.ensureWorkspace(id);
    return buildTree(root);
  }
}
