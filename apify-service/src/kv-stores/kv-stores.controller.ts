/**
 * KV Store 控制器
 *
 * 前缀: api/kv-stores
 */
import {
  Controller, Get, Post, Delete, Param, Body, Query,
  UseGuards, Logger, NotFoundException,
  DefaultValuePipe, ParseIntPipe,
} from '@nestjs/common';
import { KvStoreService } from './kv-stores.service';
import { SetKvEntryDto } from './dto/set-kv-entry.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';

@Controller('kv-stores')
export class KvStoresController {
  private readonly logger = new Logger(KvStoresController.name);

  constructor(private readonly svc: KvStoreService) {}

  /** GET /api/kv-stores — KV Store 列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('kv-stores:read')
  async list(
    @Query('actorId') actorId?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    if (actorId) {
      const [items, total] = await Promise.all([
        this.svc.getKvStoreList(actorId),
        this.svc.getKvStoreCount(actorId),
      ]);
      return { items, total, page, pageSize };
    }
    const [grouped, total] = await Promise.all([
      this.svc.getKvStoreGrouped(pageSize, offset),
      this.svc.getKvStoreGroupedCount(),
    ]);
    return { items: grouped, total, page, pageSize };
  }

  /** POST /api/kv-stores — 设置 KV 条目 */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('kv-stores:write')
  async setEntry(@Body() body: SetKvEntryDto) {
    await this.svc.setKvEntry(body);
    return null;
  }

  /** GET /api/kv-stores/:id — 获取 KV 条目列表或单个条目 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('kv-stores:read')
  async getById(@Param('id') id: string, @Query('key') key?: string) {
    if (key) {
      const entry = await this.svc.getKvEntry(id, key);
      if (!entry) throw new NotFoundException('KV 条目不存在');
      return entry;
    }
    const entries = await this.svc.getKvStoreEntries(id);
    return { items: entries };
  }

  /** DELETE /api/kv-stores/:id — 删除 KV 条目或整个 Store */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('kv-stores:write')
  async deleteById(@Param('id') id: string, @Query('key') key?: string) {
    if (key) {
      await this.svc.deleteKvEntry(id, key);
    } else {
      await this.svc.deleteKvStore(id);
    }
    return null;
  }
}
