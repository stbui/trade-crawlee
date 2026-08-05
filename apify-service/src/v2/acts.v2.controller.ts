/**
 * Apify API v2 — Acts（执行器）资源
 *
 * 官方端点：/v2/acts、/v2/acts/{id}、/v2/acts/{id}/runs、/v2/acts/{id}/validate-input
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
import { ActorService } from '../actor/actor.service';
import { RunService } from '../run/run.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';
import { mapToActorRun, mapRunStatus } from './v2.util';

@Controller('v2/actors')
@UseGuards(JwtAuthGuard)
export class ActsV2Controller {
  constructor(
    private readonly actorService: ActorService,
    private readonly runService: RunService,
  ) {}

  /** GET /v2/acts?offset&limit&search — 执行器列表 */
  @Get()
  async list(@Query('offset') offset?: string, @Query('limit') limit?: string, @Query('search') search?: string) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.actorService.getActorList({ search, offset: offsetNum, limit: limitNum });
    const total = await this.actorService.getActorCount({ search });
    return {
      data: {
        items: items.map((a) => this.toV2Actor(a)),
        total,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    };
  }

  /** POST /v2/acts — 创建执行器 */
  @Post()
  async create(@Body() body: any) {
    const actor = await this.actorService.createActor({
      name: body.name,
      description: body.description,
      tags: body.tags,
      inputSchema: body.inputSchema,
      runConfig: body.defaultRunOptions,
      sourceType: body.sourceType || 'script',
      httpTemplate: body.httpTemplate,
      status: 'active',
      isPublic: body.isPublic,
    });
    return { data: this.toV2Actor(actor) };
  }

  /** GET /v2/acts/{id} — 详情（支持 username~actorname 格式的 name 查找） */
  @Get(':id')
  async get(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id.replace(/~/g, '/'));
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    return { data: this.toV2Actor(actor) };
  }

  /** PUT /v2/acts/{id} — 更新 */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: any) {
    const actor = await this.actorService.updateActor(id, {
      name: body.name,
      description: body.description,
      tags: body.tags,
      inputSchema: body.inputSchema,
      runConfig: body.defaultRunOptions,
      sourceType: body.sourceType,
      httpTemplate: body.httpTemplate,
      isPublic: body.isPublic,
    });
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    return { data: this.toV2Actor(actor) };
  }

  /** DELETE /v2/acts/{id} */
  @Delete(':id')
  async delete(@Param('id') id: string) {
    const deleted = await this.actorService.deleteActor(id);
    if (!deleted) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    return { data: { id } };
  }

  /** POST /v2/acts/{id}/runs — 启动运行（body: { input, options }） */
  @Post(':id/runs')
  async startRun(@Param('id') id: string, @Body() body: any) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    // 官方 start/call 的 body 就是裸 input；兼容 { input } 包装
    const input = body?.input !== undefined ? body.input : (body ?? {});
    const runId = await this.runService.executeActor(id, input, 'API');
    return { data: { id: runId } };
  }

  /** GET /v2/acts/{id}/runs?status&offset&limit — 运行列表 */
  @Get(':id/runs')
  async listRuns(
    @Param('id') id: string,
    @Query('status') status?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const runs = await this.runService.getRunList({
      actorId: id,
      status: status ? status.toLowerCase() : undefined,
      offset: offsetNum,
      limit: limitNum,
    });
    const items = runs.map((r) => mapToActorRun(r));
    return {
      data: {
        items,
        total: items.length,
        offset: offsetNum,
        limit: limitNum ?? null,
        desc: false,
        count: items.length,
      },
    };
  }

  /** POST /v2/acts/{id}/validate-input — 校验输入（当前宽松校验，返回 valid） */
  @Post(':id/validate-input')
  async validateInput(@Param('id') id: string, @Body() body: any) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    return { data: { valid: true, message: 'Input is valid' } };
  }

  private toV2Actor(a: any): Record<string, unknown> {
    return {
      id: a.id,
      name: a.name,
      username: a.name,
      description: a.description,
      tags: a.tags ?? [],
      category: a.category,
      icon: a.icon,
      inputSchema: a.inputSchema ?? {},
      sourceType: a.sourceType ?? 'script',
      httpTemplate: a.httpTemplate ?? null,
      defaultRunOptions: {
        timeoutSecs: a.runConfig?.timeoutSec ?? 300,
        memoryMbytes: a.runConfig?.memoryLimitMb ?? 512,
        maxRetries: a.runConfig?.maxRetries ?? 3,
      },
      status: (a.status ?? 'draft').toUpperCase(),
      version: a.version ?? 1,
      isPublic: !!a.isPublic,
      totalRuns: a.totalRuns ?? 0,
      lastRunAt: a.lastRunAt || null,
      lastRunStatus: a.lastRunStatus ? mapRunStatus(a.lastRunStatus) : null,
      createdAt: a.createdAt || null,
      modifiedAt: a.updatedAt || null,
    };
  }
}

/**
 * /v2/acts 别名控制器（前端 Console 使用 acts 路径；官方 SDK 用 /v2/actors）
 * NestJS controller 继承：子类注册父类的全部路由
 */
@Controller('v2/acts')
@UseGuards(JwtAuthGuard)
export class ActsAliasV2Controller extends ActsV2Controller {}
