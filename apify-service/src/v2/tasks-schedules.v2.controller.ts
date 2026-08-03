/**
 * Apify API v2 — Actor Tasks 与 Schedules 资源
 *
 * 端点语义对齐 apify-client（task.js / schedule.js）：
 * - /v2/actor-tasks、/v2/actor-tasks/{id}、/v2/actor-tasks/{id}/runs、/v2/actor-tasks/{id}/input
 * - /v2/schedules、/v2/schedules/{id}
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
import { TaskService } from '../task/task.service';
import { ScheduleService } from '../schedule/schedule.service';
import { RunService } from '../run/run.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { mapToActorRun } from './v2.util';

@Controller('v2/actor-tasks')
@UseGuards(JwtAuthGuard)
export class ActorTasksV2Controller {
  constructor(
    private readonly taskService: TaskService,
    private readonly runService: RunService,
  ) {}

  /** GET /v2/actor-tasks?offset&limit — 任务列表 */
  @Get()
  async list(@Query('offset') offset?: string, @Query('limit') limit?: string) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.taskService.getTaskList({ offset: offsetNum, limit: limitNum });
    const total = await this.taskService.getTaskCount();
    return {
      data: {
        items: items.map((t) => this.toV2Task(t)),
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    };
  }

  /** POST /v2/actor-tasks — 创建任务 */
  @Post()
  async create(@Body() body: any) {
    const task = await this.taskService.createTask({
      actorId: body.actorId,
      name: body.name,
      input: body.input,
      runConfig: body.options,
    });
    return { data: this.toV2Task(task) };
  }

  /** GET /v2/actor-tasks/{id} */
  @Get(':id')
  async get(@Param('id') id: string) {
    const task = await this.taskService.getTaskById(id);
    if (!task) throw ApifyV2Error.notFound('ActorTaskNotFound', `Task ${id} not found`);
    return { data: this.toV2Task(task) };
  }

  /** PUT /v2/actor-tasks/{id} */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: any) {
    const task = await this.taskService.updateTask(id, {
      name: body.name,
      input: body.input,
      runConfig: body.options,
    });
    if (!task) throw ApifyV2Error.notFound('ActorTaskNotFound', `Task ${id} not found`);
    return { data: this.toV2Task(task) };
  }

  /** DELETE /v2/actor-tasks/{id} */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    const deleted = await this.taskService.deleteTask(id);
    if (!deleted) throw ApifyV2Error.notFound('ActorTaskNotFound', `Task ${id} not found`);
    return { data: { id } };
  }

  /** POST /v2/actor-tasks/{id}/runs — 启动任务运行 */
  @Post(':id/runs')
  async startRun(@Param('id') id: string, @Body() body: any) {
    const task = await this.taskService.getTaskById(id);
    if (!task) throw ApifyV2Error.notFound('ActorTaskNotFound', `Task ${id} not found`);
    const runId = await this.runService.executeActor(task.actorId, body?.input !== undefined ? body.input : task.input, 'TASK', undefined, id);
    return { data: { id: runId } };
  }

  /** GET /v2/actor-tasks/{id}/input */
  @Get(':id/input')
  async getInput(@Param('id') id: string) {
    const task = await this.taskService.getTaskById(id);
    if (!task) throw ApifyV2Error.notFound('ActorTaskNotFound', `Task ${id} not found`);
    return { data: task.input };
  }

  /** GET /v2/actor-tasks/{id}/runs — 该任务触发的运行记录（triggerType=TASK） */
  @Get(':id/runs')
  async listRuns(@Param('id') id: string, @Query('offset') offset?: string, @Query('limit') limit?: string) {
    const task = await this.taskService.getTaskById(id);
    if (!task) throw ApifyV2Error.notFound('ActorTaskNotFound', `Task ${id} not found`);
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const runs = await this.runService.getRunList({
      actorId: task.actorId,
      triggerType: 'TASK',
      offset: offsetNum,
      limit: limitNum,
    });
    const items = runs.map((r) => mapToActorRun(r));
    return {
      data: { items, total: items.length, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length },
    };
  }

  private toV2Task(t: any): Record<string, unknown> {
    return {
      id: t.id,
      name: t.name,
      actorId: t.actorId,
      description: t.description ?? '',
      actorName: t.actorName ?? null,
      actorIcon: t.actorIcon ?? null,
      input: t.input ?? {},
      totalRuns: t.totalRuns ?? 0,
      lastRunAt: t.lastRunAt || null,
      lastRunStatus: t.lastRunStatus || null,
      createdAt: t.createdAt || null,
      modifiedAt: t.updatedAt || null,
      updatedAt: t.updatedAt || null,
      options: t.runConfig ?? {},
      stats: { runCount: t.totalRuns ?? 0, lastRunAt: t.lastRunAt || null, lastRunStatus: t.lastRunStatus || null },
    };
  }
}

@Controller('v2/schedules')
@UseGuards(JwtAuthGuard)
export class SchedulesV2Controller {
  constructor(
    private readonly scheduleService: ScheduleService,
    private readonly runService: RunService,
  ) {}

  /** GET /v2/schedules?offset&limit */
  @Get()
  async list(@Query('offset') offset?: string, @Query('limit') limit?: string) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.scheduleService.getScheduleList({ offset: offsetNum, limit: limitNum });
    const total = await this.scheduleService.getScheduleCount();
    return {
      data: {
        items: items.map((s) => this.toV2Schedule(s)),
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    };
  }

  /** POST /v2/schedules — 创建定时任务 */
  @Post()
  async create(@Body() body: any) {
    const schedule = await this.scheduleService.createSchedule({
      name: body.name,
      cronExpression: body.cronExpression,
      isEnabled: body.isEnabled ?? true,
      actorId: body.actorId,
      input: body.input,
      actions: body.actions,
    });
    return { data: this.toV2Schedule(schedule) };
  }

  /** GET /v2/schedules/{id} */
  @Get(':id')
  async get(@Param('id') id: string) {
    const schedule = await this.scheduleService.getScheduleById(id);
    if (!schedule) throw ApifyV2Error.notFound('ScheduleNotFound', `Schedule ${id} not found`);
    return { data: this.toV2Schedule(schedule) };
  }

  /** PUT /v2/schedules/{id} */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: any) {
    const schedule = await this.scheduleService.updateSchedule(id, {
      name: body.name,
      cronExpression: body.cronExpression,
      isEnabled: body.isEnabled,
      actorId: body.actorId,
      input: body.input,
      actions: body.actions,
    });
    if (!schedule) throw ApifyV2Error.notFound('ScheduleNotFound', `Schedule ${id} not found`);
    return { data: this.toV2Schedule(schedule) };
  }

  /** DELETE /v2/schedules/{id} */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    const deleted = await this.scheduleService.deleteSchedule(id);
    if (!deleted) throw ApifyV2Error.notFound('ScheduleNotFound', `Schedule ${id} not found`);
    return { data: { id } };
  }

  private toV2Schedule(s: any): Record<string, unknown> {
    return {
      id: s.id,
      name: s.name,
      cronExpression: s.cron,
      timezone: s.timezone ?? 'UTC',
      isEnabled: !!s.isEnabled,
      isExclusive: !!s.isExclusive,
      description: s.description ?? '',
      isDeleted: false,
      createdAt: s.createdAt || null,
      modifiedAt: s.updatedAt || null,
      nextRunAt: s.nextRunAt || null,
      lastRunAt: s.lastRunAt || null,
      actions: s.actions ?? [],
      actorId: s.actorId || null,
      input: s.input ?? null,
    };
  }
}
