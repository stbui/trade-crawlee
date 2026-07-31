/**
 * 数据集控制器
 *
 * 前缀: api/datasets
 */
import {
  Controller, Get, Post, Delete, Param, Body, Query, Res,
  UseGuards, Logger, NotFoundException, BadRequestException,
  DefaultValuePipe, ParseIntPipe,
} from '@nestjs/common';
import { Response } from 'express';
import { DatasetService } from './datasets.service';
import { downloadDataset } from './export.utils';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';

@Controller('datasets')
export class DatasetsController {
  private readonly logger = new Logger(DatasetsController.name);

  constructor(private readonly svc: DatasetService) {}

  /** GET /api/datasets — 数据集列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:read')
  async list(
    @Query('actorId') actorId?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [datasets, total] = await Promise.all([
      this.svc.getDatasetList({ actorId, offset, limit: pageSize }),
      this.svc.getDatasetCount({ actorId }),
    ]);
    return { items: datasets, total, page, pageSize };
  }

  /** POST /api/datasets — 创建数据集 */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:write')
  async create(@Body() body: { name: string; actorId?: string; description?: string }) {
    return this.svc.createDataset(body);
  }

  /** GET /api/datasets/:id — 数据集详情 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:read')
  async getById(@Param('id') id: string) {
    const [dataset, stats] = await Promise.all([
      this.svc.getDatasetById(id),
      this.svc.getDatasetStats(id),
    ]);
    if (!dataset) throw new NotFoundException('数据集不存在');
    return {
      ...dataset,
      itemCount: stats?.itemCount ?? dataset.itemCount ?? 0,
      storageBytes: stats?.storageBytes ?? 0,
      readCount: stats?.readCount ?? 0,
      writeCount: stats?.writeCount ?? 0,
      cleaned: dataset.cleaned ?? 0,
    };
  }

  /** POST /api/datasets/:id/clean — 清理数据集字段 */
  @Post(':id/clean')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:write')
  async clean(@Param('id') id: string, @Body() body: { fields: string[]; removeMissing?: boolean }) {
    if (!body.fields?.length) throw new BadRequestException('缺少 fields 参数');
    await this.svc.cleanDatasetItems(id, body.fields, body.removeMissing);
    return null;
  }

  /** DELETE /api/datasets/:id — 删除数据集 */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:write')
  async delete(@Param('id') id: string) {
    await this.svc.deleteDataset(id);
    return null;
  }

  /** GET /api/datasets/:id/items — 数据集条目列表 */
  @Get(':id/items')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:read')
  async listItems(@Param('id') id: string, @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number, @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number) {
    const offset = (page! - 1) * pageSize!;
    const [items, total] = await Promise.all([
      this.svc.getDatasetItems(id, { offset, limit: pageSize }),
      this.svc.getDatasetItemCount(id),
    ]);
    return { items, total, page, pageSize };
  }

  /** POST /api/datasets/:id/items — 追加数据集条目 */
  @Post(':id/items')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:write')
  async appendItem(@Param('id') id: string, @Body() body: { data?: Record<string, unknown>; items?: Record<string, unknown>[]; runId?: string }) {
    if (body.items && Array.isArray(body.items)) {
      const results: any[] = [];
      for (const item of body.items) {
        const r = await this.svc.appendDatasetItem(id, item, body.runId);
        results.push(r);
      }
      return results;
    }
    const itemData = body.data || body;
    const runId = body.runId || undefined;
    return this.svc.appendDatasetItem(id, itemData, runId);
  }

  /** GET /api/datasets/:id/export — 导出数据集 */
  @Get(':id/export')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('datasets:read')
  async export(@Param('id') id: string, @Res() res: Response, @Query('format') format?: string, @Query('fields') fieldsStr?: string, @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number, @Query('pageSize', new DefaultValuePipe(10000), ParseIntPipe) pageSize?: number) {
    const fmt = format ?? 'json';
    const fields = fieldsStr?.split(',').filter(Boolean);
    const offset = (page! - 1) * pageSize!;

    const [items, dataset] = await Promise.all([
      this.svc.getDatasetItems(id, { offset, limit: pageSize }),
      this.svc.getDatasetById(id),
    ]);
    if (!dataset) throw new NotFoundException('数据集不存在');

    downloadDataset(items, dataset, fmt, fields, res);
  }
}
