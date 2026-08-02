/**
 * Apify API v2 — Key-Value Stores 资源
 *
 * 端点语义对齐 apify-client（key_value_store.js / key_value_store_collection.js）：
 * - 集合 getOrCreate = POST /v2/key-value-stores?name=<name>
 * - getRecord：GET /v2/key-value-stores/{id}/records/{key}?attachment=true
 *   响应体 = 裸值 + content-type 响应头；404 → {error:{type:'record-not-found'}}
 * - setRecord：PUT /v2/key-value-stores/{id}/records/{key}，body = 裸值
 *   （json 对象经 express.json 解析；text/plain 与二进制经模块级中间件解析）
 * - listKeys：exclusiveStartKey 分页，返回 {items, count, limit, isTruncated, nextExclusiveStartKey}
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
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { KvStoreService } from '../kv-stores/kv-stores.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { setPaginationHeaders } from './v2.util';

const JSON_CT = 'application/json; charset=utf-8';

/** 判断 store 是否存在（宽松模型：id 下有任意记录即存在） */
function storeExists(entries: unknown[]): boolean {
  return entries.length > 0;
}

@Controller('v2/key-value-stores')
@UseGuards(JwtAuthGuard)
export class KeyValueStoresV2Controller {
  constructor(private readonly kvStoreService: KvStoreService) {}

  /** GET /v2/key-value-stores?offset&limit — 列表（按 store 分组） */
  @Get()
  async list(
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const groups = await this.kvStoreService.getKvStoreGrouped(limitNum, offsetNum);
    const total = await this.kvStoreService.getKvStoreGroupedCount();
    return {
      data: {
        items: groups.map((g: any) => ({
          id: g.storeId,
          name: g.storeName,
          actorId: null,
          createdAt: g.createdAt || null,
          modifiedAt: g.updatedAt || null,
          keyCount: g.keys.length,
          storageBytes: g.storageBytes,
          stats: { keyCount: g.keys.length, storageBytes: g.storageBytes },
        })),
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: groups.length,
      },
    };
  }

  /** POST /v2/key-value-stores?name=<name> — 创建/打开（getOrCreate） */
  @Post()
  async create(@Query('name') name?: string, @Body() body?: any) {
    const storeName = name || body?.name;
    if (!storeName) throw ApifyV2Error.invalidInput('Store name is required');
    const id = `kv_${storeName}`;
    await this.kvStoreService.setKvEntry({
      storeId: id,
      storeName,
      key: '_meta',
      value: '{}',
      contentType: 'json',
    });
    return { data: { id, name: storeName } };
  }

  /** GET /v2/key-value-stores/{id} — 详情（不存在 → 404 KeyValueStoreNotFound） */
  @Get(':id')
  async get(@Param('id') id: string) {
    const entries = await this.kvStoreService.getKvStoreEntries(id);
    if (!storeExists(entries)) throw ApifyV2Error.notFound('KeyValueStoreNotFound', `Store ${id} not found`);
    const name = entries[0].storeName || id;
    return {
      data: {
        id,
        name,
        actorId: null,
        createdAt: entries[entries.length - 1].createdAt || null,
        modifiedAt: entries[0].updatedAt || null,
        keyCount: entries.length,
        storageBytes: entries.reduce((acc, e) => acc + (e.value?.length ?? 0), 0),
        stats: { keyCount: entries.length, storageBytes: entries.reduce((acc, e) => acc + (e.value?.length ?? 0), 0) },
      },
    };
  }

  /** POST /v2/key-value-stores/{id} — 以 id/name 打开或创建（getOrCreate） */
  @Post(':id')
  async getOrCreate(@Param('id') id: string) {
    const entries = await this.kvStoreService.getKvStoreEntries(id);
    if (storeExists(entries)) {
      return { data: { id, name: entries[0].storeName || id } };
    }
    await this.kvStoreService.setKvEntry({ storeId: id, storeName: id, key: '_meta', value: '{}', contentType: 'json' });
    return { data: { id, name: id } };
  }

  /** DELETE /v2/key-value-stores/{id} */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    await this.kvStoreService.deleteKvStore(id);
    return { data: { id } };
  }

  /** GET /v2/key-value-stores/{id}/keys?exclusiveStartKey&limit&prefix — keys 列表 */
  @Get(':id/keys')
  async listKeys(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('exclusiveStartKey') exclusiveStartKey?: string,
    @Query('limit') limit?: string,
    @Query('prefix') prefix?: string,
  ) {
    const entries = await this.kvStoreService.getKvStoreEntries(id);
    if (!storeExists(entries)) throw ApifyV2Error.notFound('KeyValueStoreNotFound', `Store ${id} not found`);

    // 按 key 排序（官方约定字典序）；存储 key 反映射为 API key（客户端视角）
    let keys = entries.map((e) => ({ key: e.key, contentType: e.contentType, size: e.value?.length ?? 0 }))
      .sort((a, b) => a.key.localeCompare(b.key));
    if (prefix) keys = keys.filter((k) => k.key.startsWith(prefix));
    if (exclusiveStartKey) keys = keys.filter((k) => k.key > exclusiveStartKey);

    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = limitNum !== undefined ? keys.slice(0, limitNum) : keys;
    const isTruncated = limitNum !== undefined && keys.length > limitNum;
    const nextExclusiveStartKey = isTruncated ? items[items.length - 1].key : null;

    const payload = {
      items,
      count: items.length,
      limit: limitNum ?? null,
      isTruncated,
      nextExclusiveStartKey,
    };
    setPaginationHeaders(res, { total: keys.length, offset: 0, limit: limitNum ?? null, count: items.length });
    return res.json({ data: payload });
  }

  /** GET /v2/key-value-stores/{id}/records/{key}?attachment=true — 读取记录（裸值 + content-type 头） */
  @Get(':id/records/:key')
  async getRecord(
    @Param('id') id: string,
    @Param('key') key: string,
    @Res() res: Response,
  ) {
    const entry = await this.kvStoreService.getKvEntry(id, key);
    if (!entry) {
      throw ApifyV2Error.notFound('record-not-found', `Key "${key}" not found in store ${id}`);
    }
    const ct = entry.contentType || 'json';
    res.set('content-type', ct);
    if (ct.startsWith('application/json') || ct === 'json') {
      return res.json(JSON.parse(entry.value || 'null'));
    }
    if (ct.startsWith('text/') || ct === 'text') {
      return res.send(entry.value);
    }
    // 二进制：value 按 base64 存，还原 Buffer
    return res.send(Buffer.from(entry.value || '', 'base64'));
  }

  /** PUT /v2/key-value-stores/{id}/records/{key} — 写入记录（body = 裸值） */
  @Put(':id/records/:key')
  async setRecord(
    @Param('id') id: string,
    @Param('key') key: string,
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (key === '_meta' && body === undefined) {
      throw ApifyV2Error.invalidInput('Record value is required');
    }
    const contentType = String(req.headers['content-type'] || 'application/json').split(';')[0].trim();
    let value: string;
    let storedContentType: string;

    if (contentType === 'application/json') {
      value = typeof body === 'string' ? body : JSON.stringify(body);
      storedContentType = JSON_CT;
    } else if (contentType === 'text/plain') {
      value = typeof body === 'string' ? body : String(body);
      storedContentType = 'text/plain; charset=utf-8';
    } else {
      // 二进制（application/octet-stream / image/* 等）：express.raw 中间件解析为 Buffer
      const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'base64');
      value = buf.toString('base64');
      storedContentType = contentType || 'application/octet-stream';
    }

    await this.kvStoreService.setKvEntry({
      storeId: id,
      storeName: id,
      key,
      value,
      contentType: storedContentType,
    });
    return res.status(201).json({ data: { key, contentType: storedContentType } });
  }

  /** DELETE /v2/key-value-stores/{id}/records/{key} */
  @Delete(':id/records/:key')
  async deleteRecord(@Param('id') id: string, @Param('key') key: string) {
    await this.kvStoreService.deleteKvEntry(id, key);
    return { data: { key } };
  }
}
