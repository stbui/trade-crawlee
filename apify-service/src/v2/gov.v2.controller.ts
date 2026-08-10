/**
 * 政务平台 API（自托管扩展，非官方 v2 对齐端点）
 *
 * GET  /v2/gov/templates                    — 场景模板列表（含标准字段/分类码表）
 * POST /v2/gov/templates/:id/instantiate    — 模板实例化：填域名建站
 */
import { Body, Controller, Get, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Response, Request } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { GovTemplateService } from '../gov-template/gov-template.service';
import { GovOverviewService } from '../gov-template/gov-overview.service';
import { InstantiateGovDto } from '../gov-template/gov-template.dtos';
import { GOV_SCENARIOS } from '../gov-template/scenarios';
import { QualityService } from '../quality/quality.service';

@Controller('v2/gov')
@UseGuards(JwtAuthGuard)
export class GovV2Controller {
  constructor(
    private readonly govTemplateService: GovTemplateService,
    private readonly govOverviewService: GovOverviewService,
    private readonly qualityService: QualityService,
  ) {}

  /** GET /v2/gov/templates — 模板列表（合并场景标准字段/分类码表，建站向导数据源） */
  @Get('templates')
  async listTemplates() {
    const rows = await this.govTemplateService.list();
    const items = rows.map((r) => {
      const scenario = GOV_SCENARIOS[r.scenario];
      return {
        ...r,
        fields: scenario ? [...scenario.fields] : [],
        categories: scenario ? scenario.categories : [],
      };
    });
    return { data: { items, total: items.length } };
  }

  /** POST /v2/gov/templates/:id/instantiate — 实例化建站 */
  @Post('templates/:id/instantiate')
  async instantiate(@Param('id') id: string, @Body() body: InstantiateGovDto) {
    const crawler = await this.govTemplateService.instantiate(id, body);
    return { data: { crawlerId: crawler.id, crawler } };
  }

  /** GET /v2/gov/sites/:id/config.yaml — 导出站点配置快照（text/yaml） */
  @Get('sites/:id/config.yaml')
  async exportSiteYaml(@Param('id') id: string, @Res() res: Response) {
    const yaml = await this.govTemplateService.exportSiteYaml(id);
    res.type('text/yaml').send(yaml);
  }

  /** GET /v2/gov/sites/overview — 站点运维总览（健康矩阵/磁盘/趋势/异常清单） */
  @Get('sites/overview')
  async overview() {
    const data = await this.govOverviewService.overview();
    return { data };
  }

  /** GET /v2/gov/sites/:id/storage-stats — 站点级存储统计（快照/附件容量 + 保留策略） */
  @Get('sites/:id/storage-stats')
  async storageStats(@Param('id') id: string) {
    const data = await this.govOverviewService.storageStats(id);
    return { data };
  }

  /** POST /v2/gov/sites/:id/cleanup — 手动触发快照保留策略清理 */
  @Post('sites/:id/cleanup')
  async cleanup(@Param('id') id: string) {
    const data = await this.govOverviewService.cleanup(id);
    return { data };
  }

  /** GET /v2/gov/sites/:id/reports?offset=&limit= — 质检报告列表（最新在前） */
  @Get('sites/:id/reports')
  async listReports(@Param('id') id: string, @Query('offset') offset?: string, @Query('limit') limit?: string) {
    const { items, total } = await this.qualityService.list(id, {
      offset: Number(offset) || 0,
      limit: limit !== undefined && limit !== '' ? Number(limit) : 20,
    });
    return { data: { items, total } };
  }

  /** PUT /v2/gov/sites/:id/config.yaml — 导入站点配置（text/yaml 原始 body，部分更新） */
  @Put('sites/:id/config.yaml')
  async importSiteYaml(@Param('id') id: string, @Req() req: Request) {
    const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const crawler = await this.govTemplateService.importSiteYaml(id, body);
    if (!crawler) {
      return { data: null };
    }
    return { data: { crawlerId: crawler.id, crawler } };
  }
}
