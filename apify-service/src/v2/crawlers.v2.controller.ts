/**
 * Apify API v2 扩展 — 爬虫实体（整站采集独立实体）
 *
 * 自托管扩展端点，照现有 v2 约定：
 * - 集合 { data: { items, total, offset, limit, desc, count } }
 * - 错误 { error: { message, type, data } }（apify-v2.error）
 * - Bearer JWT（JwtAuthGuard 同时支持 ?token= 直链）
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
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { setPaginationHeaders } from './v2.util';
import { CrawlerService } from '../crawler/crawler.service';
import { CreateCrawlerDto, UpdateCrawlerDto } from '../crawler/crawler.dtos';
import { RunService } from '../run/run.service';
import { FrontierService } from '../crawl/frontier.service';
import { SnapshotService } from '../snapshot/snapshot.service';
import { CrawlService } from '../crawl/crawl.service';
import { mapToActorRun } from './v2.util';

const toV2Crawler = (c: any) => ({
  id: c.id,
  name: c.name,
  description: c.description,
  startUrls: c.startUrls,
  allowedDomains: c.allowedDomains,
  sitemapUrl: c.sitemapUrl,
  respectRobots: c.respectRobots,
  perHostDelayMs: c.perHostDelayMs,
  maxConcurrency: c.maxConcurrency,
  maxPagesPerRun: c.maxPagesPerRun,
  refreshIntervalDays: c.refreshIntervalDays,
  timeoutSec: c.timeoutSec,
  retry: c.retry,
  snapshot: c.snapshot,
  parseRules: c.parseRules,
  parseTasks: c.parseTasks,
  categoryRules: c.categoryRules,
  proxyUrls: c.proxyUrls,
  browserConfig: c.browserConfig,
  status: c.status,
  defaultDatasetId: c.defaultDatasetId,
  totalRuns: c.totalRuns,
  lastRunAt: c.lastRunAt,
  lastRunStatus: c.lastRunStatus,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

@Controller('v2/crawlers')
@UseGuards(JwtAuthGuard)
export class CrawlersV2Controller {
  constructor(
    private readonly crawlerService: CrawlerService,
    private readonly runService: RunService,
    private readonly frontierService: FrontierService,
    private readonly snapshotService: SnapshotService,
    private readonly crawlService: CrawlService,
  ) {}

  /** GET /v2/crawlers?search=&offset=&limit= — 爬虫列表 */
  @Get()
  async list(@Res() res: Response, @Query('search') search?: string, @Query('offset') offset?: string, @Query('limit') limit?: string) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const rows = await this.crawlerService.getCrawlerList({ search: search || undefined, offset: offsetNum, limit: limitNum });
    const total = await this.crawlerService.getCrawlerCount({ search: search || undefined });
    const items = rows.map(toV2Crawler);
    setPaginationHeaders(res, { total, offset: offsetNum, limit: limitNum ?? null, count: items.length });
    return res.json({ data: { items, total, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length } });
  }

  /** POST /v2/crawlers — 创建爬虫 */
  @Post()
  async create(@Body() body: CreateCrawlerDto) {
    const crawler = await this.crawlerService.createCrawler(body, 'API');
    return { data: toV2Crawler(crawler) };
  }

  /** GET /v2/crawlers/{id} — 爬虫详情 */
  @Get(':id')
  async get(@Param('id') id: string) {
    const crawler = await this.crawlerService.getCrawlerById(id);
    if (!crawler) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${id} not found`);
    return { data: toV2Crawler(crawler) };
  }

  /** PUT /v2/crawlers/{id} — 更新爬虫 */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: UpdateCrawlerDto) {
    const crawler = await this.crawlerService.updateCrawler(id, body, 'API');
    if (!crawler) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${id} not found`);
    return { data: toV2Crawler(crawler) };
  }

  /** DELETE /v2/crawlers/{id} — 删除爬虫 */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    const deleted = await this.crawlerService.deleteCrawler(id, 'API');
    if (!deleted) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${id} not found`);
    return { data: { id } };
  }

  /** GET /v2/crawlers/{id}/runs?status&offset&limit — 运行记录 */
  @Get(':id/runs')
  async listRuns(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('status') status?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const crawler = await this.crawlerService.getCrawlerById(id);
    if (!crawler) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${id} not found`);
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const [runs, total] = await Promise.all([
      this.runService.getRunList({
        crawlerId: id,
        status: status ? status.toLowerCase() : undefined,
        offset: offsetNum,
        limit: limitNum,
      }),
      this.runService.getRunCount({
        crawlerId: id,
        status: status ? status.toLowerCase() : undefined,
      }),
    ]);
    const items = runs.map((r) => mapToActorRun(r));
    setPaginationHeaders(res, { total, offset: offsetNum, limit: limitNum ?? null, count: items.length });
    return res.json({
      data: {
        items,
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    });
  }

  /** GET /v2/crawlers/{id}/urls?status=&offset=&limit= — URL Frontier 视图 */
  @Get(':id/urls')
  async listUrls(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('status') status?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const { rows, total } = await this.frontierService.listUrls(id, {
      status: status || undefined,
      offset: offsetNum,
      limit: limitNum,
    });
    const items = rows.map((u) => ({
      id: u.id,
      url: u.url,
      urlNormalized: u.urlNormalized,
      status: u.status,
      depth: u.depth,
      priority: u.priority,
      referrer: u.referrer,
      category: u.category,
      redirectTo: u.redirectTo,
      lastSha256: u.lastSha256,
      lastFetchedAt: u.lastFetchedAt,
      nextFetchAt: u.nextFetchAt,
      retryCount: u.retryCount,
      maxRetries: u.maxRetries,
      error: u.error,
      discoveredAt: u.discoveredAt,
    }));
    setPaginationHeaders(res, { total, offset: offsetNum, limit: limitNum ?? null, count: items.length });
    return res.json({
      data: { items, total, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length },
    });
  }

  /** GET /v2/crawlers/{id}/snapshots?parseStatus=&taskId=&category=&offset=&limit= — 快照索引 */
  @Get(':id/snapshots')
  async listSnapshots(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('parseStatus') parseStatus?: string,
    @Query('taskId') taskId?: string,
    @Query('category') category?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const { rows, total } = await this.snapshotService.listSnapshots({
      siteId: id,
      parseStatus: parseStatus || undefined,
      taskId: taskId || undefined,
      category: category || undefined,
      offset: offsetNum,
      limit: limitNum,
    });
    const items = rows.map((s) => ({
      id: s.id,
      url: s.url,
      category: s.category,
      finalUrl: s.finalUrl,
      statusCode: s.statusCode,
      mimeType: s.mimeType,
      charset: s.charset,
      sha256: s.sha256,
      size: s.size,
      gzSize: s.gzSize,
      storedPath: s.storedPath,
      fetchedAt: s.fetchedAt,
      version: s.version,
      parseStatus: s.parseStatus,
      // 惰性语义：任务无状态行 = pending；无 taskId 过滤时保持列值
      parseTaskStatus: s.parseTaskStatus ?? (taskId ? 'pending' : s.parseStatus),
      parseTaskError: s.parseTaskError,
    }));
    setPaginationHeaders(res, { total, offset: offsetNum, limit: limitNum ?? null, count: items.length });
    return res.json({
      data: { items, total, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length },
    });
  }

  /** GET /v2/crawlers/{id}/stats — 站点统计（frontier / 快照 / 磁盘） */
  @Get(':id/stats')
  async getStats(@Param('id') id: string) {
    const stats = await this.crawlService.getSiteStats(id);
    return { data: stats };
  }

  /** GET /v2/crawlers/{id}/warc?since=&until= — WARC 1.1 导出（流式下载） */
  @Get(':id/warc')
  async exportWarc(
    @Res() res: Response,
    @Param('id') id: string,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    await this.crawlService.exportWarc(id, res, {
      since: since || undefined,
      until: until || undefined,
    });
  }

  /** POST /v2/crawlers/{id}/urls/requeue — 批量重试失败 URL（failed → queued） */
  @Post(':id/urls/requeue')
  async requeueFailed(@Param('id') id: string) {
    const requeued = await this.crawlService.requeueFailed(id);
    return { data: { requeued } };
  }

  /** POST /v2/crawlers/{id}/runs — 启动爬虫运行（body: { input, full?, fromStart? }） */
  @Post(':id/runs')
  async startRun(@Param('id') id: string, @Body() body: any) {
    const crawler = await this.crawlerService.getCrawlerById(id);
    if (!crawler) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${id} not found`);
    // body 可为 { input, fromStart } 包装或裸 input（官方 start/call 语义）；
    // fromStart 是运行选项（非采集输入），从顶层透传并入 input 供执行器消费
    const input = body?.input !== undefined ? body.input : (body ?? {});
    if (body?.input !== undefined && body?.fromStart !== undefined && input.fromStart === undefined) {
      input.fromStart = body.fromStart;
    }
    const runId = await this.runService.executeCrawlerRun(id, input, 'API');
    return { data: { id: runId } };
  }
}
