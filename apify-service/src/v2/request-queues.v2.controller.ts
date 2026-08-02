/**
 * Apify API v2 — Request Queues 资源
 *
 * 端点语义对齐 apify-client（request_queue.js）：
 * - 集合 getOrCreate = POST /v2/request-queues?name=<name>
 * - head/lock = POST /v2/request-queues/{id}/head/lock?limit&lockSecs&clientKey
 * - prolong = PUT /v2/request-queues/{id}/requests/{requestId}/lock（no-op，宿主锁不过期）
 * - deleteRequestLock = DELETE /v2/request-queues/{id}/requests/{requestId}/lock（no-op）
 * - unlock = POST /v2/request-queues/{id}/requests/unlock?clientKey（no-op）
 * - 资源端点响应体 { data: <对象> }（pluckData 约定）
 */
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { RequestQueueService } from '../request-queues/request-queues.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { uid } from '../common/utils';

@Controller('v2/request-queues')
@UseGuards(JwtAuthGuard)
export class RequestQueuesV2Controller {
  constructor(private readonly requestQueueService: RequestQueueService) {}

  /** GET /v2/request-queues?offset&limit — 队列列表 */
  @Get()
  async list(@Query('offset') offset?: string, @Query('limit') limit?: string) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.requestQueueService.getStats({ offset: offsetNum, limit: limitNum });
    const total = await this.requestQueueService.getQueueCount();
    return {
      data: {
        items: items.map((q) => ({
          id: q.id,
          name: q.name,
          actorId: null,
          createdAt: q.createdAt || null,
          modifiedAt: q.updatedAt || null,
          totalRequestCount: q.total,
          handledRequestCount: q.handled,
          pendingRequestCount: q.pending,
          stats: {
            requested: q.total,
            handled: q.handled,
            pending: q.pending,
            failed: q.failed,
            storageBytes: q.storageBytes,
          },
        })),
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    };
  }

  /** 按 name 查找队列（getOrCreate 幂等用） */
  private async getQueueByName(name: string) {
    const all = await this.requestQueueService.getStats({});
    return all.find((q) => q.name === name) ?? null;
  }

  /** 解析 idOrName → 队列信息（先按 id，再按 name） */
  private async resolveQueue(idOrName: string) {
    let info = await this.requestQueueService.getQueueInfo(idOrName);
    if (!info) {
      const byName = await this.getQueueByName(idOrName);
      if (byName) {
        info = { id: byName.id, name: byName.name, total: byName.total, handled: byName.handled, pending: byName.pending };
      }
    }
    return info;
  }

  /** POST /v2/request-queues?name=<name> — 创建/打开（getOrCreate：存在则返回现有） */
  @Post()
  async create(@Query('name') name?: string, @Body() body?: any) {
    const queueName = name || body?.name;
    if (!queueName) throw ApifyV2Error.invalidInput('Queue name is required');
    const existing = await this.getQueueByName(queueName);
    if (existing) return { data: { id: existing.id, name: existing.name } };
    const result = await this.requestQueueService.createQueue({ name: queueName, queueId: uid() });
    return { data: { id: result.id, name: result.name } };
  }

  /** GET /v2/request-queues/{id} — 详情（id 不存在时按 name 查找） */
  @Get(':id')
  async get(@Param('id') id: string) {
    let info = await this.requestQueueService.getQueueInfo(id);
    if (!info) {
      const byName = await this.getQueueByName(id);
      if (!byName) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
      info = { id: byName.id, name: byName.name, total: byName.total, handled: byName.handled, pending: byName.pending };
    }
    return {
      data: {
        id: info.id,
        name: info.name,
        actorId: null,
        createdAt: null,
        modifiedAt: null,
        totalRequestCount: info.total,
        handledRequestCount: info.handled,
        pendingRequestCount: info.pending,
        stats: { requested: info.total, handled: info.handled, pending: info.pending },
      },
    };
  }

  /** POST /v2/request-queues/{id} — 以 id/name 打开或创建（getOrCreate） */
  @Post(':id')
  async getOrCreate(@Param('id') id: string) {
    const info = await this.resolveQueue(id);
    if (info) return { data: { id: info.id, name: info.name } };
    const result = await this.requestQueueService.createQueue({ name: id, queueId: id });
    return { data: { id: result.id, name: result.name } };
  }

  /** DELETE /v2/request-queues/{id} */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    await this.requestQueueService.deleteQueue(info.id);
    return { data: { id: info.id } };
  }

  /** GET /v2/request-queues/{id}/head?limit — 队列头部（不改变状态） */
  @Get(':id/head')
  async listHead(@Param('id') id: string, @Query('limit') limit?: string) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const limitNum = Math.max(1, Number(limit) || 1);
    const items = await this.requestQueueService.getHeadItems(info.id, limitNum);
    return {
      data: {
        items: items.map((i) => ({
          id: i.id,
          retryCount: i.retryCount,
          uniqueKey: i.uniqueKey,
          url: i.url,
          method: i.method,
        })),
        limit: limitNum,
        queueModifiedAt: new Date().toISOString(),
        hadMultipleClients: false,
        queueHasLockedRequests: false,
      },
    };
  }

  /** POST /v2/request-queues/{id}/head/lock?limit&lockSecs&clientKey — 原子取锁（listAndLockHead） */
  @Post(':id/head/lock')
  async listAndLockHead(
    @Param('id') id: string,
    @Query('limit') limit?: string,
    @Query('lockSecs') lockSecs?: string,
  ) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const limitNum = Math.max(1, Number(limit) || 25);
    const lockSecsNum = Number(lockSecs) || 60;
    const rows = await this.requestQueueService.listAndLockHead(info.id, limitNum);
    return {
      data: {
        items: rows.map((r) => ({
          id: r.id,
          retryCount: r.retryCount,
          uniqueKey: r.uniqueKey,
          url: r.url,
          method: r.method,
          lockSecs: lockSecsNum,
        })),
        limit: limitNum,
        lockSecs: lockSecsNum,
        queueModifiedAt: new Date().toISOString(),
        hadMultipleClients: false,
        queueHasLockedRequests: rows.length >= limitNum,
      },
    };
  }

  /** GET /v2/request-queues/{id}/requests?exclusiveStartId&offset&limit&status — 请求列表 */
  @Get(':id/requests')
  async listRequests(
    @Param('id') id: string,
    @Query('exclusiveStartId') exclusiveStartId?: string,
    @Query('offset') offsetQ?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
  ) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;

    // exclusiveStartId → 定位到该 id 的位置，从其后取（近似 offset）；显式 offset 优先
    let offset = Number(offsetQ) || 0;
    if (!offsetQ && exclusiveStartId) {
      const all = await this.requestQueueService.getItems(info.id, { status });
      const idx = all.findIndex((i) => i.id === exclusiveStartId);
      offset = idx >= 0 ? idx + 1 : 0;
    }
    const items = await this.requestQueueService.getItems(info.id, { status, offset, limit: limitNum });
    const total = status
      ? await this.requestQueueService.getCount(id, status)
      : info.total;
    return {
      data: {
        items: items.map((i) => this.toV2Request(i)),
        total,
        count: items.length,
        offset,
        limit: limitNum ?? null,
        desc: false,
      },
    };
  }

  /** POST /v2/request-queues/{id}/requests?forefront&clientKey — 添加请求 */
  @Post(':id/requests')
  async addRequest(@Param('id') id: string, @Body() body: any) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    if (!body || typeof body !== 'object' || !body.url) {
      throw ApifyV2Error.invalidInput('Request must contain a "url"');
    }
    const existing = await this.requestQueueService.getItems(info.id, {});
    const wasAlreadyHandled = existing.some((i) => i.uniqueKey === (body.uniqueKey || body.url) && i.status === 'handled');
    const result = await this.requestQueueService.addRequest(info.id, {
      url: body.url,
      uniqueKey: body.uniqueKey || body.url,
      method: body.method,
      headers: body.headers,
      payload: body.payload === undefined || body.payload === null
        ? ''
        : typeof body.payload === 'string'
          ? body.payload
          : JSON.stringify(body.payload),
      priority: body.priority,
      maxRetries: body.maxRetries,
    });
    if (!result) {
      const dup = existing.find((i) => i.uniqueKey === (body.uniqueKey || body.url));
      return {
        data: {
          requestId: dup?.id ?? '',
          wasAlreadyPresent: true,
          wasAlreadyHandled: dup?.status === 'handled',
        },
      };
    }
    return {
      data: {
        requestId: result.id,
        wasAlreadyPresent: false,
        wasAlreadyHandled,
      },
    };
  }

  /** POST /v2/request-queues/{id}/requests/batch?clientKey — 批量添加 */
  @Post(':id/requests/batch')
  async batchAddRequests(@Param('id') id: string, @Body() body: any) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const requests = Array.isArray(body?.requests) ? body.requests : Array.isArray(body) ? body : [];
    if (!requests.length) return { data: { processedRequests: [] } };
    for (const r of requests) {
      if (!r?.url) throw ApifyV2Error.invalidInput('Each request must contain a "url"');
    }
    const result = await this.requestQueueService.batchAdd(info.id, requests.map((r: any) => ({
      url: r.url,
      uniqueKey: r.uniqueKey || r.url,
      method: r.method,
      headers: r.headers,
      payload: r.payload === undefined || r.payload === null
        ? ''
        : typeof r.payload === 'string'
          ? r.payload
          : JSON.stringify(r.payload),
      priority: r.priority,
      maxRetries: r.maxRetries,
    })));
    const processedRequests = [
      ...result.added.map((a) => ({
        requestId: a.id,
        uniqueKey: a.uniqueKey,
        wasAlreadyPresent: false,
        wasAlreadyHandled: false,
      })),
      ...result.duplicated.map((d) => ({
        uniqueKey: d.uniqueKey,
        wasAlreadyPresent: true,
        wasAlreadyHandled: false,
      })),
    ];
    // unprocessedRequests 必须存在（apify-client 用 response.unprocessedRequests.length 判断限流）
    return { data: { processedRequests, unprocessedRequests: [] } };
  }

  /** GET /v2/request-queues/{id}/requests/{requestId} */
  @Get(':id/requests/:requestId')
  async getRequest(@Param('id') id: string, @Param('requestId') requestId: string) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const item = await this.requestQueueService.getItem(info.id, requestId);
    if (!item) throw ApifyV2Error.notFound('RequestNotFound', `Request ${requestId} not found`);
    return { data: this.toV2Request(item) };
  }

  /** PUT /v2/request-queues/{id}/requests/{requestId} — 更新（handledAt → handled；否则回 pending + retry） */
  @Put(':id/requests/:requestId')
  async updateRequest(@Param('id') id: string, @Param('requestId') requestId: string, @Body() body: any) {
    if (!body || typeof body !== 'object') throw ApifyV2Error.invalidInput('Request body is required');
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const result = await this.requestQueueService.updateItem(info.id, requestId, body);
    if (!result) throw ApifyV2Error.notFound('RequestNotFound', `Request ${requestId} not found`);
    return { data: result };
  }

  /** DELETE /v2/request-queues/{id}/requests/{requestId} */
  @Delete(':id/requests/:requestId')
  async deleteRequest(@Param('id') id: string, @Param('requestId') requestId: string) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const deleted = await this.requestQueueService.deleteRequest(info.id, requestId);
    if (!deleted) throw ApifyV2Error.notFound('RequestNotFound', `Request ${requestId} not found`);
    return { data: { requestId } };
  }

  /** PUT /v2/request-queues/{id}/requests/{requestId}/lock?lockSecs — 续锁（宿主锁不过期，但必须返回 lockExpiresAt 供 crawlee 判定） */
  @Put(':id/requests/:requestId/lock')
  async prolongRequestLock(
    @Param('id') id: string,
    @Param('requestId') requestId: string,
    @Query('lockSecs') lockSecs?: string,
  ) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const item = await this.requestQueueService.getItem(info.id, requestId);
    if (!item) throw ApifyV2Error.notFound('RequestNotFound', `Request ${requestId} not found`);
    const lockSecsNum = Number(lockSecs) || 60;
    return {
      data: {
        lockSecs: lockSecsNum,
        lockExpiresAt: new Date(Date.now() + lockSecsNum * 1000).toISOString(),
        queueModifiedAt: new Date().toISOString(),
        wasLockRequest: item.status === 'processing',
      },
    };
  }

  /** DELETE /v2/request-queues/{id}/requests/{requestId}/lock — 释放锁（no-op） */
  @Delete(':id/requests/:requestId/lock')
  async deleteRequestLock(@Param('id') id: string, @Param('requestId') requestId: string) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    const item = await this.requestQueueService.getItem(info.id, requestId);
    if (!item) throw ApifyV2Error.notFound('RequestNotFound', `Request ${requestId} not found`);
    return { data: { requestId, wasLockRequest: item.status === 'processing' } };
  }

  /** POST /v2/request-queues/{id}/requests/unlock?clientKey — 批量解锁（no-op） */
  @Post(':id/requests/unlock')
  async unlockRequests(@Param('id') id: string) {
    const info = await this.resolveQueue(id);
    if (!info) throw ApifyV2Error.notFound('RequestQueueNotFound', `Queue ${id} not found`);
    return { data: { unlockedCount: 0 } };
  }

  private toV2Request(i: any): Record<string, unknown> {
    // Crawlee ow 校验：optional 字段传 null 会被拒绝，未设置时必须省略（undefined → JSON 序列化自动丢弃）
    return {
      id: i.id,
      url: i.url,
      uniqueKey: i.uniqueKey,
      method: i.method ?? 'GET',
      headers: i.headers ?? {},
      payload: !i.payload || i.payload === 'null' || i.payload === 'undefined' ? undefined : i.payload,
      priority: i.priority ?? 0,
      retryCount: i.retryCount ?? 0,
      maxRetries: i.maxRetries ?? 3,
      errorMessages: i.errorMessages ?? [],
      status: (i.status ?? 'pending').toUpperCase(),
      handledAt: i.handledAt || undefined,
      createdAt: i.createdAt || undefined,
      modifiedAt: i.updatedAt || undefined,
    };
  }
}
