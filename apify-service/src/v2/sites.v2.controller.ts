/**
 * Apify API v2 扩展 — 整站采集（模块 A 爬虫）
 *
 * 自托管扩展端点（非官方 v2 兼容面），照现有 v2 约定：
 * - 集合 { data: { items, total, offset, limit, desc, count } }
 * - 错误 { error: { message, type, data } }（apify-v2.error）
 * - Bearer JWT（JwtAuthGuard 同时支持 ?token= 直链，快照回放可用）
 */
import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Res,
  UseGuards,
  DefaultValuePipe,
  ParseIntPipe,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { setPaginationHeaders } from './v2.util';
import { CrawlService } from '../crawl/crawl.service';
import { FrontierService } from '../crawl/frontier.service';
import { SnapshotService } from '../snapshot/snapshot.service';
import { RunService } from '../run/run.service';
import { CrawlerService } from '../crawler/crawler.service';
import { crawlerToSiteHttpTemplate } from '../crawl/crawler-migration';
import { parseSiteConfig } from '../crawl/site-config';

/** GET /v2/sites/:actorId/urls|snapshots|stats — 整站采集状态 */
@Controller('v2/sites')
@UseGuards(JwtAuthGuard)
export class SitesV2Controller {
  constructor(
    private readonly crawlService: CrawlService,
    private readonly frontierService: FrontierService,
    private readonly snapshotService: SnapshotService,
    private readonly runService: RunService,
    private readonly crawlerService: CrawlerService,
  ) {}

  /** POST /v2/sites/{actorId}/parse — 触发离线解析（body: { full?: boolean }，full=全量重放）
   *  @deprecated 使用 POST /v2/crawlers/{id}/runs（爬虫实体化后保留别名，参数不变） */
  @Post(':actorId/parse')
  async triggerParse(@Param('actorId') actorId: string, @Body() body: any) {
    const crawler = await this.crawlerService.getCrawlerById(actorId);
    if (!crawler) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${actorId} not found`);
    const runId = await this.runService.executeCrawlerRun(
      actorId,
      { mode: 'parse', full: !!(body?.full ?? false) },
      'API',
    );
    return { data: { id: runId } };
  }

  /** GET /v2/sites/{actorId}/urls?status=&offset=&limit= — URL Frontier 视图 */
  @Get(':actorId/urls')
  async listUrls(
    @Res() res: Response,
    @Param('actorId') actorId: string,
    @Query('status') status?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const { rows, total } = await this.frontierService.listUrls(actorId, {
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
      redirectTo: u.redirectTo,
      lastSha256: u.lastSha256,
      lastFetchedAt: u.lastFetchedAt,
      nextFetchAt: u.nextFetchAt,
      retryCount: u.retryCount,
      maxRetries: u.maxRetries,
      error: u.error,
      discoveredAt: u.discoveredAt,
    }));
    setPaginationHeaders(res, {
      total,
      offset: offsetNum,
      limit: limitNum ?? null,
      count: items.length,
    });
    return res.json({
      data: { items, total, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length },
    });
  }

  /** GET /v2/sites/{actorId}/snapshots?parseStatus=&offset=&limit= — 快照索引 */
  @Get(':actorId/snapshots')
  async listSnapshots(
    @Res() res: Response,
    @Param('actorId') actorId: string,
    @Query('parseStatus') parseStatus?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const { rows, total } = await this.snapshotService.listSnapshots({
      siteId: actorId,
      parseStatus: parseStatus || undefined,
      offset: offsetNum,
      limit: limitNum,
    });
    const items = rows.map((s) => ({
      id: s.id,
      url: s.url,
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
    }));
    setPaginationHeaders(res, {
      total,
      offset: offsetNum,
      limit: limitNum ?? null,
      count: items.length,
    });
    return res.json({
      data: { items, total, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length },
    });
  }

  /** GET /v2/sites/{actorId}/stats — 站点统计（frontier / 快照 / 磁盘） */
  @Get(':actorId/stats')
  async getStats(@Param('actorId') actorId: string) {
    const stats = await this.crawlService.getSiteStats(actorId);
    return { data: stats };
  }

  /** GET /v2/sites/{actorId}/trend?days=14 — 每日采集趋势 */
  @Get(':actorId/trend')
  async getTrend(
    @Param('actorId') actorId: string,
    @Query('days', new DefaultValuePipe(14), ParseIntPipe) days?: number,
  ) {
    const trend = await this.crawlService.getSiteTrend(actorId, Math.min(days ?? 14, 90));
    return { items: trend };
  }

  /** GET /v2/sites/{actorId}/warc?since=&until= — WARC 1.1 导出（流式下载） */
  @Get(':actorId/warc')
  async exportWarc(
    @Res() res: Response,
    @Param('actorId') actorId: string,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    await this.crawlService.exportWarc(actorId, res, {
      since: since || undefined,
      until: until || undefined,
    });
  }

  /** POST /v2/sites/{actorId}/urls/requeue — 批量重试失败 URL（failed → queued） */
  @Post(':actorId/urls/requeue')
  async requeueFailed(@Param('actorId') actorId: string) {
    const requeued = await this.crawlService.requeueFailed(actorId);
    return { data: { requeued } };
  }

  /** POST /v2/sites/{actorId}/cleanup — 手动触发快照保留策略清理
   *  @deprecated 爬虫实体化后保留别名，参数不变 */
  @Post(':actorId/cleanup')
  async cleanup(@Param('actorId') actorId: string) {
    const crawler = await this.crawlerService.getCrawlerById(actorId);
    if (!crawler) throw ApifyV2Error.notFound('CrawlerNotFound', `Crawler ${actorId} not found`);
    const result = await this.crawlService.cleanupSnapshots(
      actorId,
      parseSiteConfig(crawlerToSiteHttpTemplate(crawler)),
    );
    return { data: result };
  }
}

/** GET /v2/snapshots/:id/content — 原始 HTML 快照回放；GET /v2/snapshots/diff — 版本对比 */
@Controller('v2/snapshots')
@UseGuards(JwtAuthGuard)
export class SnapshotsV2Controller {
  constructor(private readonly snapshotService: SnapshotService) {}

  /** GET /v2/snapshots/diff?a={id}&b={id} — 两个快照版本的行级差异（注意：需声明在 :id 路由前） */
  @Get('diff')
  async diff(
    @Query('a') aId?: string,
    @Query('b') bId?: string,
  ) {
    if (!aId || !bId) {
      throw ApifyV2Error.invalidInput('diff 需要 a 与 b 两个快照 id');
    }
    const result = await this.snapshotService.diffSnapshots(aId, bId);
    if (!result) {
      throw ApifyV2Error.notFound('SnapshotNotFound', '快照不存在');
    }
    const brief = (s: typeof result.a) => ({
      id: s.id,
      url: s.url,
      version: s.version,
      fetchedAt: s.fetchedAt,
      sha256: s.sha256,
      size: s.size,
    });
    return {
      data: {
        a: brief(result.a),
        b: brief(result.b),
        changed: result.changed,
        removed: result.removed,
        added: result.added,
      },
    };
  }

  /** GET /v2/snapshots/{id}/content?token= — 返回解压后的原始 HTML */
  @Get(':id/content')
  async getContent(@Res() res: Response, @Param('id') id: string) {
    let content;
    try {
      content = await this.snapshotService.getSnapshotContent(id);
    } catch (err: any) {
      if (err?.status === 404) {
        throw ApifyV2Error.notFound('SnapshotNotFound', `Snapshot ${id} not found`);
      }
      throw err;
    }
    const { body, row } = content;
    const charset = row.charset || 'utf-8';
    res.set('content-type', `text/html; charset=${charset}`);
    res.set('content-disposition', `inline; filename="${row.sha256.slice(0, 16)}.html"`);
    res.set('x-snapshot-url', encodeURIComponent(row.url));
    res.set('x-snapshot-sha256', row.sha256);
    res.set('x-snapshot-fetched-at', row.fetchedAt);
    return res.send(body);
  }
}
