/**
 * 招投标垂直 API（自托管扩展）
 *
 * GET  /v2/gov/tenders/items?筛选      — 公告多维筛选（类型/地区/时间/金额/关键词）
 * GET  /v2/gov/tenders/projects/:no    — 项目编号关联时间线（招标→变更→中标全流程）
 * PUT  /v2/gov/tenders/items/:itemId/project — 手动补关联项目编号
 * GET  /v2/gov/tenders/export.xlsx     — 标准台账导出（全字段 + 附件链接）
 */
import { Body, Controller, Get, Param, Put, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenderIndexService } from '../tender/tender-index.service';

@Controller('v2/gov/tenders')
@UseGuards(JwtAuthGuard)
export class TendersV2Controller {
  constructor(private readonly tenderIndexService: TenderIndexService) {}

  /** GET /v2/gov/tenders/items — 公告多维筛选 */
  @Get('items')
  async listItems(
    @Res() res: Response,
    @Query('crawlerId') crawlerId?: string,
    @Query('tenderType') tenderType?: string,
    @Query('region') region?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('minAmount') minAmount?: string,
    @Query('maxAmount') maxAmount?: string,
    @Query('keyword') keyword?: string,
    @Query('tenderNo') tenderNo?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : 20;
    const { items, total } = await this.tenderIndexService.queryItems({
      crawlerId: crawlerId || undefined,
      tenderType: tenderType || undefined,
      region: region || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      minAmount: minAmount !== undefined && minAmount !== '' ? Number(minAmount) : undefined,
      maxAmount: maxAmount !== undefined && maxAmount !== '' ? Number(maxAmount) : undefined,
      keyword: keyword || undefined,
      tenderNo: tenderNo || undefined,
      offset: offsetNum,
      limit: limitNum,
    });
    return res.json({ data: { items, total, offset: offsetNum, limit: limitNum, count: items.length } });
  }

  /** GET /v2/gov/tenders/projects/:projectNo — 项目关联时间线 */
  @Get('projects/:projectNo')
  async projectTimeline(@Param('projectNo') projectNo: string) {
    const items = await this.tenderIndexService.projectTimeline(projectNo);
    return { data: { projectNo, items, count: items.length } };
  }

  /** PUT /v2/gov/tenders/items/:itemId/project — 手动补关联 */
  @Put('items/:itemId/project')
  async updateProject(@Param('itemId') itemId: string, @Body() body: { projectNo?: string }) {
    if (!body?.projectNo || !String(body.projectNo).trim()) {
      return { data: { ok: false, error: 'projectNo 必填' } };
    }
    const ok = await this.tenderIndexService.updateProjectNo(itemId, String(body.projectNo).trim());
    return { data: { ok, itemId, projectNo: String(body.projectNo).trim() } };
  }

  /** GET /v2/gov/tenders/export.xlsx — 标准 Excel 台账导出（?token= 直链兼容） */
  @Get('export.xlsx')
  async exportExcel(
    @Res() res: Response,
    @Query('crawlerId') crawlerId?: string,
    @Query('tenderType') tenderType?: string,
    @Query('region') region?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('keyword') keyword?: string,
  ) {
    const buf = await this.tenderIndexService.exportExcel({
      crawlerId: crawlerId || undefined,
      tenderType: tenderType || undefined,
      region: region || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      keyword: keyword || undefined,
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="tender-ledger-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    res.send(buf);
  }
}
