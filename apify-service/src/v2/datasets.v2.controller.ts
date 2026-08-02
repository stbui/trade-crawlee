/**
 * Apify API v2 — Datasets 资源
 *
 * 端点语义对齐 apify-client（dataset_collection.js / dataset.js）：
 * - 集合 getOrCreate = POST /v2/datasets?name=<name>
 * - 资源端点响应体 { data: <对象> }（pluckData 约定）
 * - items 列表 = 裸数组 + x-apify-pagination-* 头
 * - pushItems body = 裸数组/对象（非包装）
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  Res,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { DatasetService } from '../datasets/datasets.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { setPaginationHeaders } from './v2.util';

@Controller('v2/datasets')
@UseGuards(JwtAuthGuard)
export class DatasetsV2Controller {
  constructor(private readonly datasetService: DatasetService) {}

  /** GET /v2/datasets?offset&limit&desc&actorId — 数据集列表 */
  @Get()
  async list(
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
    @Query('desc') desc?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.datasetService.getDatasetList({
      offset: offsetNum,
      limit: limitNum,
    });
    const total = await this.datasetService.getDatasetCount();
    const payload = {
      items: items.map((d) => this.toV2Dataset(d)),
      total,
      offset: offsetNum,
      limit: limitNum ?? null,
      desc: desc === 'true',
      count: items.length,
    };
    return { data: payload };
  }

  /** POST /v2/datasets?name=<name> — 创建（getOrCreate 语义：存在则返回现有） */
  @Post()
  async create(@Query('name') name?: string, @Body() body?: any) {
    const datasetName = name || body?.name;
    if (!datasetName) {
      throw ApifyV2Error.invalidInput('Dataset name is required');
    }
    const existing = await this.datasetService.getDatasetByName(datasetName);
    if (existing) return { data: this.toV2Dataset(existing) };
    const dataset = await this.datasetService.createDataset({ name: datasetName });
    return { data: this.toV2Dataset(dataset) };
  }

  /** GET /v2/datasets/{id} — 详情（id 不存在 → 404 DatasetNotFound） */
  @Get(':id')
  async get(@Param('id') id: string) {
    const dataset = await this.datasetService.getDatasetById(id);
    if (!dataset) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);
    return { data: this.toV2Dataset(dataset) };
  }

  /** POST /v2/datasets/{id} — 以 id/name 打开或创建（getOrCreate） */
  @Post(':id')
  async getOrCreate(@Param('id') id: string) {
    const existing = await this.datasetService.getDatasetById(id);
    if (existing) return { data: this.toV2Dataset(existing) };
    const created = await this.datasetService.createDataset({ name: id });
    return { data: this.toV2Dataset(created) };
  }

  /** DELETE /v2/datasets/{id} */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    const existing = await this.datasetService.getDatasetById(id);
    if (!existing) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);
    await this.datasetService.deleteDataset(id);
    return { data: { id } };
  }

  /** GET /v2/datasets/{id}/items — 裸数组 + 分页头 */
  @Get(':id/items')
  async listItems(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
    @Query('desc') desc?: string,
    @Query('clean') clean?: string,
    @Query('fields') fields?: string,
  ) {
    const dataset = await this.datasetService.getDatasetById(id);
    if (!dataset) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);

    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const descBool = desc === 'true';

    const rows = await this.datasetService.getDatasetItems(id, {
      offset: offsetNum,
      limit: limitNum,
      desc: descBool,
    });
    // clean=true 时过滤掉 data 为空的条目
    const items = clean === 'true'
      ? rows.filter((r) => Object.keys(r.data ?? {}).length > 0)
      : rows;
    let data = items.map((r) => r.data);
    if (fields) {
      const fieldList = fields.split(',').map((f) => f.trim()).filter(Boolean);
      data = data.map((item) => {
        const out: Record<string, unknown> = {};
        for (const f of fieldList) out[f] = (item as Record<string, unknown>)?.[f];
        return out;
      });
    }

    const total = await this.datasetService.getDatasetItemCount(id);
    setPaginationHeaders(res, {
      total,
      offset: offsetNum,
      limit: limitNum ?? null,
      count: data.length,
      desc: descBool,
    });
    return res.json(data);
  }

  /** POST /v2/datasets/{id}/items — 追加条目（body = 裸数组或单对象） */
  @Post(':id/items')
  async pushItems(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const dataset = await this.datasetService.getDatasetById(id);
    if (!dataset) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);

    // 与 run 关联（若请求方携带 runId query，则回写 run.items_count）
    const runId = (req.query.runId as string) || undefined;
    const items = Array.isArray(body) ? body : [body];
    if (!items.length) return { data: null };
    if (items.some((i) => typeof i !== 'object' || i === null)) {
      throw ApifyV2Error.invalidInput('Dataset items must be objects or an array of objects');
    }
    for (const item of items) {
      await this.datasetService.appendDatasetItem(id, item, runId);
    }
    return { data: null };
  }

  /** GET /v2/datasets/{id}/items/download?format=json|csv — 流式下载 */
  @Get(':id/items/download')
  async downloadItems(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('format') format?: string,
    @Query('fields') fields?: string,
  ) {
    const dataset = await this.datasetService.getDatasetById(id);
    if (!dataset) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);

    const fmt = (format || 'json').toLowerCase();
    const rows = await this.datasetService.getDatasetItems(id, {});
    const fieldList = fields?.split(',').map((f) => f.trim()).filter(Boolean) || [];
    const pick = (item: Record<string, unknown>) => {
      if (!fieldList.length) return item;
      const out: Record<string, unknown> = {};
      for (const f of fieldList) out[f] = item[f];
      return out;
    };

    // HTML 表格预览（前端 run-detail output 页使用）
    if (fmt === 'html') {
      const htmlItems = rows.slice(0, 1000).map((r) => pick(r.data));
      const cols = fieldList.length ? fieldList : (htmlItems[0] ? Object.keys(htmlItems[0]) : []);
      const esc = (v: unknown) => String(v ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
      const head = cols.map((c) => `<th>${esc(c)}</th>`).join('');
      const body = htmlItems
        .map((it) => `<tr>${cols.map((c) => `<td>${esc((it as Record<string, unknown>)[c])}</td>`).join('')}</tr>`)
        .join('');
      res.set('content-type', 'text/html; charset=utf-8');
      return res.send(
        `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Dataset Preview</title>` +
        `<style>body{font-family:system-ui,sans-serif;margin:16px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:6px 10px;font-size:13px;text-align:left}th{background:#f5f5f5;position:sticky;top:0}</style>` +
        `</head><body><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`,
      );
    }

    if (fmt === 'csv') {
      const first = rows[0]?.data ?? {};
      const cols = fieldList.length ? fieldList : Object.keys(first);
      const esc = (v: unknown) => {
        const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => esc((r.data as Record<string, unknown>)?.[c])).join(','))];
      res.set('content-type', 'text/csv; charset=utf-8');
      return res.send(lines.join('\n'));
    }

    res.set('content-type', 'application/json; charset=utf-8');
    return res.json(rows.map((r) => pick(r.data)));
  }

  /** GET /v2/datasets/{id}/statistics */
  @Get(':id/statistics')
  async statistics(@Param('id') id: string) {
    const dataset = await this.datasetService.getDatasetById(id);
    if (!dataset) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);
    const stats = await this.datasetService.getDatasetStats(id);
    return {
      data: {
        itemCount: stats.itemCount ?? 0,
        cleanItemCount: 0,
        storageBytes: stats.storageBytes ?? 0,
        readCount: stats.readCount ?? 0,
        writeCount: stats.writeCount ?? 0,
      },
    };
  }

  /** POST /v2/datasets/{id}/clean — 清理条目（当前为空实现，返回 200） */
  @Post(':id/clean')
  async clean(@Param('id') id: string) {
    const dataset = await this.datasetService.getDatasetById(id);
    if (!dataset) throw ApifyV2Error.notFound('DatasetNotFound', `Dataset ${id} not found`);
    await this.datasetService.cleanDatasetItems(id);
    return { data: { cleanedItemsCount: 0 } };
  }

  private toV2Dataset(d: {
    id: string; name: string; actorId: string; itemCount: number; createdAt: string; updatedAt: string;
  }): Record<string, unknown> {
    return {
      id: d.id,
      name: d.name,
      actorId: d.actorId || null,
      createdAt: d.createdAt || null,
      modifiedAt: d.updatedAt || null,
      itemCount: d.itemCount ?? 0,
      cleanItemCount: 0,
      stats: {
        readCount: 0,
        writeCount: d.itemCount ?? 0,
        storageBytes: 0,
      },
    };
  }
}
