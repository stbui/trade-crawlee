/**
 * Apify Actors 控制器
 *
 * 处理 Actor 相关的所有路由：CRUD / 构建 / 克隆 / Issues / Reviews / 运行 / 统计 / 版本 / 工作区
 *
 * 前缀: api/actors
 */
import {
  Controller, Get, Post, Put, Patch, Delete, Param, Body, Query,
  UseGuards, Logger, BadRequestException, NotFoundException,
  ParseIntPipe, DefaultValuePipe,
} from '@nestjs/common';
import { ActorService, AuthUser } from './actor.service';
import { IssueService } from './issue.service';
import { ReviewService } from './review.service';
import { RunService } from '../run/run.service';
import { KvStoreService } from '../kv-stores/kv-stores.service';
import { CreateActorDto, UpdateActorDto, BuildActorDto } from './actor.dtos';
import { ExecuteActorDto } from '../run/dto/execute-actor.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';
import { User } from '../common/decorators/user.decorator';

@Controller('actors')
export class ActorsController {
  private readonly logger = new Logger(ActorsController.name);

  constructor(
    private readonly actorService: ActorService,
    private readonly issueService: IssueService,
    private readonly reviewService: ReviewService,
    private readonly runService: RunService,
    private readonly kvStoreService: KvStoreService,
  ) {}

  // ================================================================
  // CRUD
  // ================================================================

  /** GET /api/actors — Actor 列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async list(
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [items, total] = await Promise.all([
      this.actorService.getActorList({ status, category, search, offset, limit: pageSize }),
      this.actorService.getActorCount({ search }),
    ]);
    return { items, total, page, pageSize };
  }

  /** POST /api/actors — 创建 Actor */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async create(@User() user: AuthUser, @Body() body: CreateActorDto) {
    if (!body.name) throw new BadRequestException('缺少必填字段: name');
    return this.actorService.createActor(body, user.userId);
  }

  /** GET /api/actors/:id — Actor 详情 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async getById(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw new NotFoundException('Actor 不存在');
    return actor;
  }

  /** PUT /api/actors/:id — 更新 Actor */
  @Put(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async update(@Param('id') id: string, @Body() body: UpdateActorDto) {
    const actor = await this.actorService.updateActor(id, body);
    if (!actor) throw new NotFoundException('Actor 不存在');
    return actor;
  }

  /** DELETE /api/actors/:id — 删除 Actor */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async delete(@Param('id') id: string) {
    const ok = await this.actorService.deleteActor(id);
    if (!ok) throw new NotFoundException('Actor 不存在');
    return null;
  }

  // ================================================================
  // Builds
  // ================================================================

  /** GET /api/actors/:id/builds — 构建记录列表 */
  @Get(':id/builds')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async listBuilds(
    @Param('id') id: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [versions, total] = await Promise.all([
      this.actorService.getActorVersions(id, { offset, limit: pageSize }),
      this.actorService.getActorVersionCount(id),
    ]);
    const builds = (versions || []).map((v: any) => {
      const note = v.change_note || '';
      const isBuild = note.startsWith('构建');
      const isSuccess = note.startsWith('构建成功');
      return {
        id: `build_v${v.version}`,
        actorId: v.actor_id,
        version: v.version,
        buildTag: `v${v.version}`,
        status: isBuild ? (isSuccess ? 'succeeded' : 'failed') : 'snapshot',
        type: isBuild ? (isSuccess ? 'build_success' : 'build_failed') : 'snapshot',
        sourceType: '', error: isBuild && !isSuccess ? note.replace('构建失败: ', '') : undefined,
        note, startedAt: v.created_at, finishedAt: v.created_at, createdAt: v.created_at,
      };
    });
    return { items: builds, total, page, pageSize };
  }

  /** POST /api/actors/:id/builds — 构建 Actor */
  @Post(':id/builds')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async createBuild(@Param('id') id: string, @Body() body: BuildActorDto) {
    return this.actorService.buildActor(id, { buildDocker: body?.buildDocker === true });
  }

  // ================================================================
  // Clone
  // ================================================================

  /** POST /api/actors/:id/clone — 克隆 Actor */
  @Post(':id/clone')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async clone(@User() user: AuthUser, @Param('id') id: string) {
    const source = await this.actorService.getActorById(id);
    if (!source) throw new NotFoundException('Actor 不存在');
    const cloneData: any = { ...source, name: `${source.name} (副本)`, createdBy: user.userId };
    delete cloneData.id;
    return this.actorService.createActor(cloneData, user.userId);
  }

  // ================================================================
  // Issues
  // ================================================================

  /** GET /api/actors/:id/issues — Issue 列表 */
  @Get(':id/issues')
  @UseGuards(JwtAuthGuard)
  async listIssues(@Param('id') id: string, @Query('status') status?: string) {
    const items = await this.issueService.getIssueList(id, status || 'all');
    return { items };
  }

  /** POST /api/actors/:id/issues — 创建 Issue */
  @Post(':id/issues')
  @UseGuards(JwtAuthGuard)
  async createIssue(@User() user: AuthUser, @Param('id') id: string, @Body() body: { title: string; severity?: string; description?: string }) {
    if (!body.title?.trim()) throw new BadRequestException('Issue 标题不能为空');
    return this.issueService.createIssue({ actorId: id, title: body.title.trim(), severity: body.severity || 'medium', description: body.description || '', reporter: user.username || user.userId || 'system' });
  }

  /** PATCH /api/actors/:id/issues/:issueId/status — 更新 Issue 状态 */
  @Patch(':id/issues/:issueId/status')
  @UseGuards(JwtAuthGuard)
  async updateIssueStatus(@Param('issueId') issueId: string, @Body() body: { status: string }) {
    if (!body.status) throw new BadRequestException('缺少 status 参数');
    await this.issueService.updateIssueStatus(issueId, body.status);
    return null;
  }

  /** DELETE /api/actors/:id/issues/:issueId — 删除 Issue */
  @Delete(':id/issues/:issueId')
  @UseGuards(JwtAuthGuard)
  async deleteIssue(@Param('issueId') issueId: string) {
    await this.issueService.deleteIssue(issueId);
    return null;
  }

  // ================================================================
  // Reviews
  // ================================================================

  /** GET /api/actors/:id/reviews — 评价列表 + 统计 */
  @Get(':id/reviews')
  @UseGuards(JwtAuthGuard)
  async listReviews(@Param('id') id: string, @Query('rating') rating?: string) {
    const r = parseInt(rating || '0', 10);
    const [items, stats] = await Promise.all([
      this.reviewService.getReviewList(id, r || undefined),
      this.reviewService.getReviewStats(id),
    ]);
    return { items, stats };
  }

  /** POST /api/actors/:id/reviews — 提交评价 */
  @Post(':id/reviews')
  @UseGuards(JwtAuthGuard)
  async createReview(@User() user: AuthUser, @Param('id') id: string, @Body() body: { rating?: number; stars?: number; text?: string; comment?: string }) {
    const rating = body.rating || body.stars;
    if (!rating || rating < 1 || rating > 5) throw new BadRequestException('评分必须在 1-5 之间');
    return this.reviewService.createReview({ actorId: id, author: user.username || user.userId || 'anonymous', rating, text: (body.text || body.comment || '').trim() });
  }

  /** PATCH /api/actors/:id/reviews/:reviewId/helpful — 标记有用 */
  @Patch(':id/reviews/:reviewId/helpful')
  @UseGuards(JwtAuthGuard)
  async markHelpful(@Param('reviewId') reviewId: string) {
    await this.reviewService.markReviewHelpful(reviewId);
    return null;
  }

  // ================================================================
  // Runs (under actor scope)
  // ================================================================

  /** GET /api/actors/:id/runs — Actor 运行记录列表 */
  @Get(':id/runs')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async listActorRuns(@Param('id') id: string, @Query('status') status?: string, @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number, @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number, @Query('days') days?: string) {
    const d = parseInt(days || '0', 10);
    const offset = (page! - 1) * pageSize!;
    const [runs, total] = await Promise.all([
      this.runService.getRunList({ actorId: id, status, offset, limit: pageSize, days: d > 0 ? d : undefined }),
      this.runService.getRunCount({ actorId: id, status, days: d > 0 ? d : undefined }),
    ]);
    return { items: runs, total, page, pageSize };
  }

  /** POST /api/actors/:id/runs — 启动 Actor 运行 */
  @Post(':id/runs')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async executeActor(@User() user: AuthUser, @Param('id') id: string, @Body() body: ExecuteActorDto) {
    const input = body?.input ?? {};
    const triggerType = body?.triggerType ?? 'manual';
    this.logger.log(`执行 Actor: id=${id}, userId=${user.userId}, input=${JSON.stringify(input).slice(0, 100)}`);
    const runId = await this.runService.executeActor(id, input, triggerType, user.userId);
    this.logger.log(`Actor 运行已启动: ${runId}`);
    return { runId };
  }

  /** GET /api/actors/:id/runs/:runId — 运行详情 */
  @Get(':id/runs/:runId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async getActorRun(@Param('runId') runId: string) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw new NotFoundException('运行记录不存在');
    const storage = await this.runService.enrichRunStorage(run);
    return { ...run, storage };
  }

  /** POST /api/actors/:id/runs/:runId — 中止 / 重试 / 恢复运行 */
  @Post(':id/runs/:runId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async controlActorRun(@User() user: AuthUser, @Param('id') id: string, @Param('runId') runId: string, @Body() body: { action?: string }) {
    const action = body?.action ?? 'stop';
    if (action === 'stop') { await this.runService.stopActor(runId); return { status: 'aborted' }; }
    if (action === 'retry') {
      const run = await this.runService.getRunById(runId);
      if (!run) throw new NotFoundException('运行记录不存在');
      const newRunId = await this.runService.executeActor(id, run.input, 'manual', user.userId);
      return { runId: newRunId, status: 'running' };
    }
    if (action === 'resurrect') {
      const run = await this.runService.getRunById(runId);
      if (!run) throw new NotFoundException('运行记录不存在');
      const checkpoint = await this.kvStoreService.getKvEntry(`run_state_${runId}`, 'checkpoint');
      const input = checkpoint ? (checkpoint as any).value || run.input : run.input;
      const newRunId = await this.runService.executeActor(id, input, 'manual', user.userId);
      return { runId: newRunId, status: 'running', resurrected: true };
    }
    throw new BadRequestException(`未知操作: ${action}`);
  }

  /** DELETE /api/actors/:id/runs/:runId — 删除运行记录 */
  @Delete(':id/runs/:runId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async deleteActorRun(@Param('runId') runId: string) {
    const ok = await this.runService.deleteRun(runId);
    if (!ok) throw new NotFoundException('运行记录不存在');
    return null;
  }

  // ================================================================
  // Stats (per actor)
  // ================================================================

  /** GET /api/actors/:id/stats — Actor 运行统计 */
  @Get(':id/stats')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async actorStats(@Param('id') id: string) {
    return this.actorService.getActorStats(id);
  }

  // ================================================================
  // Versions
  // ================================================================

  /** GET /api/actors/:id/versions — 版本历史 */
  @Get(':id/versions')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async listVersions(
    @Param('id') id: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [versions, total] = await Promise.all([
      this.actorService.getActorVersions(id, { offset, limit: pageSize }),
      this.actorService.getActorVersionCount(id),
    ]);
    return { items: versions, total, page, pageSize };
  }

  /** POST /api/actors/:id/versions — 回滚到指定版本 */
  @Post(':id/versions')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async rollbackVersion(@Param('id') id: string, @Body() body: { version: number }) {
    if (!body.version) throw new BadRequestException('缺少 version');
    const actor = await this.actorService.rollbackActorVersion(id, body.version);
    if (!actor) throw new NotFoundException('版本不存在');
    return actor;
  }

  /** DELETE /api/actors/:id/versions/:version — 删除版本 */
  @Delete(':id/versions/:version')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async deleteVersion(@Param('id') id: string, @Param('version', ParseIntPipe) version: number) {
    await this.actorService.deleteActorVersion(id, version);
    return null;
  }

}
