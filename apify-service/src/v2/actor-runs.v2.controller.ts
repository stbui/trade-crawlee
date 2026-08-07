/**
 * Apify API v2 — Actor Runs 资源
 *
 * GET /v2/actor-runs/{runId} 为官方 apify SDK 硬性依赖（chargingManager 兜底读取，
 * 404 会导致 Actor.init() 失败）。响应含 pricingInfo/chargedEventCounts/options 字段。
 */
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { RunService } from '../run/run.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { mapToActorRun } from './v2.util';

@Controller('v2/actor-runs')
@UseGuards(JwtAuthGuard)
export class ActorRunsV2Controller {
  constructor(private readonly runService: RunService) {}

  /** GET /v2/actor-runs?status&offset&limit — 运行列表（全局 runs 页） */
  @Get()
  async list(
    @Query('status') status?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const statusLower = status ? status.toLowerCase() : undefined;
    const [runs, total] = await Promise.all([
      this.runService.getRunList({ status: statusLower, offset: offsetNum, limit: limitNum }),
      this.runService.getRunCount({ status: statusLower }),
    ]);
    const items = runs.map((r) => mapToActorRun(r));
    return {
      data: {
        items,
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    };
  }

  /** GET /v2/actor-runs/{runId} — 运行详情（chargingManager 依赖） */
  @Get(':runId')
  async get(@Param('runId') runId: string) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${runId} not found`);
    return { data: mapToActorRun(run) };
  }

  /** PUT /v2/actor-runs/{runId} — 更新（statusMessage，Actor.setStatusMessage 调用） */
  @Put(':runId')
  async update(@Param('runId') runId: string, @Body() body: any) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${runId} not found`);
    if (body && body.statusMessage !== undefined) {
      await this.runService.updateStatusMessage(runId, String(body.statusMessage));
    }
    const updated = await this.runService.getRunById(runId);
    return { data: mapToActorRun(updated!) };
  }

  /** DELETE /v2/actor-runs/{runId} — 删除运行（级联清理关联存储） */
  @Delete(':runId')
  async delete(@Param('runId') runId: string) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${runId} not found`);
    await this.runService.deleteRun(runId);
    return { data: { id: runId } };
  }

  /** POST /v2/actor-runs/{runId}/abort — 中止运行 */
  @Post(':runId/abort')
  async abort(@Param('runId') runId: string) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${runId} not found`);
    await this.runService.abortRun(runId);
    const updated = await this.runService.getRunById(runId);
    return { data: mapToActorRun(updated!) };
  }

  /** GET /v2/actor-runs/{runId}/log?stream=true — 运行日志（官方 LogClient 流式格式） */
  @Get(':runId/log')
  async getLog(
    @Res() res: any,
    @Param('runId') runId: string,
    @Query('stream') stream?: string,
  ) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${runId} not found`);
    const logs = await this.runService.getRunLogs(runId, {});
    const lines = logs.map((l) => `[${l.timestamp}] ${l.level.toUpperCase()} ${l.message}`);

    // stream=true：返回纯文本流（StreamedLog 按行解析，带 ISO 时间戳）
    if (stream === 'true') {
      res.set('content-type', 'text/plain; charset=utf-8');
      return res.send(lines.join('\n') + (lines.length ? '\n' : ''));
    }
    // @Res() 注入后 Nest 不自动发送返回值，需显式 res.json
    return res.json({ data: lines.join('\n') });
  }
}
