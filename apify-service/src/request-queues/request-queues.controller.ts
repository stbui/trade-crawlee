/**
 * 请求队列控制器
 *
 * 前缀: api/request-queues
 */
import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
  UseGuards, Logger, DefaultValuePipe, ParseIntPipe,
} from '@nestjs/common';
import { RequestQueueService } from './request-queues.service';
import { AddRequestDto } from './dto/add-request.dto';
import { UpdateRequestDto } from './dto/update-request.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';

@Controller('request-queues')
export class RequestQueuesController {
  private readonly logger = new Logger(RequestQueuesController.name);

  constructor(private readonly svc: RequestQueueService) {}

  /** GET /api/request-queues — 请求队列列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:read')
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [items, total] = await Promise.all([
      this.svc.getStats({ offset, limit: pageSize }),
      this.svc.getQueueCount(),
    ]);
    return { items, total, page, pageSize };
  }

  /** POST /api/request-queues/batch-delete — 批量删除请求队列（必须在 :id 之前定义，避免被路由吞掉） */
  @Post('batch-delete')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async batchDelete(@Body() body: { ids: string[] }) {
    const count = await this.svc.batchDelete(body.ids || []);
    return { deleted: count };
  }

  /** GET /api/request-queues/:id — 请求队列详情 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:read')
  async getById(@Param('id') id: string, @Query('status') status?: string, @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number, @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number) {
    const offset = (page! - 1) * pageSize!;
    const [items, pending, handled, failed] = await Promise.all([
      this.svc.getItems(id, { status, offset, limit: pageSize }),
      this.svc.getCount(id, 'pending'),
      this.svc.getCount(id, 'handled'),
      this.svc.getCount(id, 'failed'),
    ]);
    return { items, total: pending + handled + failed, pending, handled, failed, page, pageSize };
  }

  /** POST /api/request-queues/:id — 添加请求到队列 */
  @Post(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async addRequest(@Param('id') id: string, @Body() body: AddRequestDto) {
    return this.svc.addRequest(id, {
      url: body.url, uniqueKey: body.uniqueKey || body.url,
      method: body.method || 'GET', headers: body.headers || {},
      payload: body.payload || '', priority: body.priority || 0,
    });
  }

  /** POST /api/request-queues — 创建/打开请求队列（幂等） */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async createQueue(@Body() body: { name: string; queueId: string; actorId?: string; runId?: string }) {
    return this.svc.createQueue(body);
  }

  /** POST /api/request-queues/:id/fetch-next — 获取并认领下一个待处理请求 */
  @Post(':id/fetch-next')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async fetchNext(@Param('id') id: string) {
    return this.svc.fetchNext(id);
  }

  /** POST /api/request-queues/:id/items/:itemId/mark-handled — 标记请求为已处理 */
  @Post(':id/items/:itemId/mark-handled')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async markHandled(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.svc.markHandled(id, itemId);
  }

  /** POST /api/request-queues/:id/items/:itemId/reclaim — 回收请求用于重试 */
  @Post(':id/items/:itemId/reclaim')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async reclaimItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.svc.reclaimItem(id, itemId);
  }

  /** GET /api/request-queues/:id/head — 获取队列头部（limit>1 时返回 { items }，Crawlee listHead 适配用） */
  @Get(':id/head')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:read')
  async getHead(
    @Param('id') id: string,
    @Query('limit', new DefaultValuePipe(1), ParseIntPipe) limit: number,
  ) {
    if (limit <= 1) return this.svc.getHead(id);
    const items = await this.svc.getHeadItems(id, limit);
    return { items, queueModifiedAt: new Date().toISOString() };
  }

  /** GET /api/request-queues/:id/items/:itemId — 获取单个请求条目详情（Crawlee getRequest 适配用） */
  @Get(':id/items/:itemId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:read')
  async getItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.svc.getItem(id, itemId);
  }

  /** PUT /api/request-queues/:id/items/:itemId — 更新请求条目（handledAt 标记处理 / 回 pending，Crawlee updateRequest 适配用） */
  @Put(':id/items/:itemId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async updateItem(@Param('id') id: string, @Param('itemId') itemId: string, @Body() body: UpdateRequestDto) {
    return this.svc.updateItem(id, itemId, body as unknown as Record<string, unknown>);
  }

  /** GET /api/request-queues/:id/info — 获取队列统计信息 */
  @Get(':id/info')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:read')
  async getQueueInfo(@Param('id') id: string) {
    return this.svc.getQueueInfo(id);
  }

  /** DELETE /api/request-queues/:id — 删除单个请求队列 */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('request-queues:write')
  async delete(@Param('id') id: string) {
    await this.svc.deleteQueue(id);
    return null;
  }
}
