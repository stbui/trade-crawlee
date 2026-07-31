/**
 * Apify Runs 控制器
 *
 * 处理所有运行记录相关的路由：CRUD / 中止 / 日志 / SSE 流
 *
 * 前缀: api/runs
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Sse,
  UseGuards,
  Logger,
  NotFoundException,
  DefaultValuePipe,
  ParseIntPipe,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { RunService } from './run.service';
import { logBusInstance } from '../common/logbus';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';

@Controller('runs')
export class RunController {
  private readonly logger = new Logger(RunController.name);

  constructor(private readonly runService: RunService) {}

  /** GET /api/runs — 全局运行记录列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:read')
  async list(
    @Query('status') status?: string,
    @Query('actorId') actorId?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(20), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [runs, total] = await Promise.all([
      this.runService.getRunList({ actorId, status, offset, limit: pageSize }),
      this.runService.getRunCount({ actorId, status }),
    ]);
    return { items: runs, total, page, pageSize };
  }

  /** GET /api/runs/:runId — 运行详情（含存储信息） */
  @Get(':runId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:read')
  async getById(@Param('runId') runId: string) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw new NotFoundException('运行记录不存在');
    const storage = await this.runService.enrichRunStorage(run);
    return { ...run, storage };
  }

  /** POST /api/runs/:runId/output — 写入运行输出（ActorKit.exit 回传） */
  @Post(':runId/output')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:write')
  async setOutput(
    @Param('runId') runId: string,
    @Body() body: { output?: unknown },
  ) {
    const ok = await this.runService.setRunOutput(runId, body?.output ?? null);
    if (!ok) throw new NotFoundException('运行记录不存在');
    return null;
  }

  /** POST /api/runs/:runId/abort — 中止运行 */
  @Post(':runId/abort')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:write')
  async abort(@Param('runId') runId: string) {
    const run = await this.runService.abortRun(runId);
    if (!run) throw new NotFoundException('运行记录不存在');
    return run;
  }

  /** DELETE /api/runs/:runId — 删除运行记录 */
  @Delete(':runId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:write')
  async delete(@Param('runId') runId: string) {
    const ok = await this.runService.deleteRun(runId);
    if (!ok) throw new NotFoundException('运行记录不存在');
    return null;
  }

  /** GET /api/runs/:runId/log — 运行日志 */
  @Get(':runId/log')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:read')
  async getLog(
    @Param('runId') runId: string,
    @Query('level') level?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(100), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const logs = await this.runService.getRunLogs(runId, { level, offset, limit: pageSize });
    return { items: logs, page, pageSize };
  }

  /**
   * GET /api/runs/:runId/log/stream — SSE 实时日志流
   *
   * 使用 NestJS @Sse() 装饰器 + RxJS Observable 实现
   */
  @Sse(':runId/log/stream')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('runs:read')
  async streamLog(
    @Param('runId') runId: string,
  ): Promise<Observable<MessageEvent>> {
    const TERMINAL_STATUSES = new Set([
      'succeeded',
      'failed',
      'aborted',
      'timeout',
    ]);

    const [history, currentRun] = await Promise.all([
      this.runService.getRunLogs(runId).catch(() => []),
      this.runService.getRunById(runId).catch(() => null),
    ]);

    return new Observable<MessageEvent>((subscriber) => {
      try {
        for (const log of history) {
          subscriber.next({
            data: JSON.stringify({ type: 'log', ...log }),
          } as MessageEvent);
        }

        if (currentRun) {
          subscriber.next({
            data: JSON.stringify({
              type: 'status',
              status: currentRun.status,
              data: {
                runId,
                finishedAt: (currentRun as any).finishedAt,
                error: (currentRun as any).error,
              },
            }),
          } as MessageEvent);
        }

        if (currentRun && TERMINAL_STATUSES.has(currentRun.status)) {
          subscriber.next({
            data: JSON.stringify({ type: 'done', status: currentRun.status }),
          } as MessageEvent);
          subscriber.complete();
          return;
        }

        const unsubLog = logBusInstance.subscribe(runId, (entry) => {
          subscriber.next({
            data: JSON.stringify({ type: 'log', ...entry }),
          } as MessageEvent);
        });

        const unsubStatus = logBusInstance.subscribeStatus(runId, (data) => {
          subscriber.next({
            data: JSON.stringify({
              type: 'status',
              status: data.status,
              data: data.data,
            }),
          } as MessageEvent);
          if (TERMINAL_STATUSES.has(data.status)) {
            subscriber.next({
              data: JSON.stringify({ type: 'done', status: data.status }),
            } as MessageEvent);
            setTimeout(() => {
              unsubLog();
              unsubStatus();
              subscriber.complete();
            }, 1000);
          }
        });

        const heartbeat = setInterval(() => {
          subscriber.next({
            data: JSON.stringify({ type: 'heartbeat' }),
          } as MessageEvent);
        }, 15_000);

        const timeout = setTimeout(() => {
          clearInterval(heartbeat);
          unsubLog();
          unsubStatus();
          subscriber.complete();
        }, 120_000);

        subscriber.add(() => {
          clearInterval(heartbeat);
          clearTimeout(timeout);
          unsubLog();
          unsubStatus();
        });
      } catch (err) {
        this.logger.error(`SSE 流错误: ${(err as Error).message}`);
        subscriber.error(err);
      }
    });
  }
}
