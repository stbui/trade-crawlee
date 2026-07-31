/**
 * 工作区控制器
 *
 * 处理 Actor 工作区文件管理路由
 * 源码以文件系统为唯一来源（data/actors/<id>/），不再与数据库双向同步。
 *
 * 前缀: api/actors/:id/workspace
 */
import {
  Controller, Get, Put, Delete, Param, Body, Query,
  UseGuards, Logger, BadRequestException,
} from '@nestjs/common';
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { WorkspaceService } from './workspace.service';
import { PutFileDto } from './workspace.dtos';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { generatePackageJson } from './package-gen';

@Controller('actors')
export class WorkspaceController {
  private readonly logger = new Logger(WorkspaceController.name);

  constructor(
    private readonly workspaceService: WorkspaceService,
  ) {}

  /** 确保工作区目录存在（目录不存在则自动创建默认文件） */
  private async ensureWorkspaceReady(id: string): Promise<void> {
    const exists = await this.workspaceService.ensureWorkspace(id);
    if (!exists) {
      throw new Error('工作区创建失败');
    }
  }

  /** GET /api/actors/:id/workspace — 获取文件树或文件内容 */
  @Get(':id/workspace')
  @UseGuards(JwtAuthGuard)
  async get(@Param('id') id: string, @Query('action') action?: string, @Query('path') filePath?: string) {
    await this.ensureWorkspaceReady(id);

    const act = action || 'tree';
    if (act === 'file') {
      if (!filePath) throw new BadRequestException('缺少 path 参数');
      if (WorkspaceService.BLOCKED_WORKSPACE_FILES.has(filePath.split('/').pop() || '')) throw new BadRequestException('禁止操作此文件');
      const content = await this.workspaceService.readFile(id, filePath);
      return { content };
    }
    const items = await this.workspaceService.getTree(id);
    return { items };
  }

  /** PUT /api/actors/:id/workspace — 写入文件或创建目录 */
  @Put(':id/workspace')
  @UseGuards(JwtAuthGuard)
  async put(
    @Param('id') id: string,
    @Query('path') filePath: string,
    @Body() body: PutFileDto,
  ) {
    if (!filePath) throw new BadRequestException('缺少 path 参数');
    if (WorkspaceService.BLOCKED_WORKSPACE_FILES.has(filePath.split('/').pop() || '')) throw new BadRequestException('禁止操作此文件');
    await this.workspaceService.writeFile(id, filePath, body?.content ?? '', body?.isDirectory);

    // 当写入 src/main.js 时，自动检测并同步 package.json
    if (filePath === 'src/main.js' && body.content != null) {
      await this.ensurePackageJson(id, body.content).catch((err) =>
        this.logger.warn(`自动同步 package.json 失败: ${(err as Error).message}`),
      );
    }

    return { path: filePath };
  }

  /**
   * 根据 src/main.js 内容自动生成或更新 package.json
   * - 添加 "type": "module"
   * - 检测 import 裸依赖并写入 dependencies
   * - 即使无外部依赖，也确保 ESM 类型正确（支持顶层 await）
   */
  private async ensurePackageJson(id: string, sourceCode: string): Promise<void> {
    const root = await this.workspaceService.getWorkspacePath(id);
    const pkgPath = resolve(root, 'package.json');

    let existing: string | null = null;
    try {
      existing = await readFile(pkgPath, 'utf-8');
    } catch {
      // package.json 不存在，从零生成
    }

    // 检查是否包含 ESM 语法（import / export / 顶层 await）
    const hasEsmSyntax =
      /\bimport\s+/.test(sourceCode) ||
      /\bexport\s+/.test(sourceCode) ||
      /\bawait\b/.test(sourceCode);

    if (!hasEsmSyntax && !existing) {
      return; // 纯 CJS 且无已有 package.json，无需干预
    }

    const updated = generatePackageJson(existing, sourceCode, id);
    if (updated) {
      const content = JSON.stringify(updated, null, 2) + '\n';
      await writeFile(pkgPath, content, 'utf-8');
      this.logger.log(`已自动同步 package.json (${Object.keys(updated.dependencies || {}).length} 个依赖)`);
    }
  }

  /** DELETE /api/actors/:id/workspace — 删除文件 */
  @Delete(':id/workspace')
  @UseGuards(JwtAuthGuard)
  async remove(@Param('id') id: string, @Query('path') filePath: string) {
    if (!filePath) throw new BadRequestException('缺少 path 参数');
    if (WorkspaceService.BLOCKED_WORKSPACE_FILES.has(filePath.split('/').pop() || '')) throw new BadRequestException('禁止操作此文件');
    await this.workspaceService.deleteFile(id, filePath);
    return null;
  }
}
