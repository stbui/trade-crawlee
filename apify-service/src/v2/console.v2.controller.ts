/**
 * Apify API v2 — 平台扩展资源（前端 Console 数据源 + 官方剩余资源）
 *
 * 官方对齐：webhooks / actor-builds / actor versions / store / users / usage / limits
 * 自托管扩展（v2 命名风格）：source-files / ai / log-stream / bookmarks / issues / reviews /
 *   messages / notification-preferences / stats / proxies / billing / settings/workspace /
 *   actor-templates / api-tokens
 */
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Req,
  Res,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { ActorService } from '../actor/actor.service';
import { IssueService } from '../actor/issue.service';
import { ReviewService } from '../actor/review.service';
import { RunService } from '../run/run.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { WebhookService } from '../webhook/webhook.service';
import { BookmarkService } from '../bookmarks/bookmark.service';
import { NotificationService } from '../notifications/notification.service';
import { BillingService } from '../billing/billing.service';
import { SettingsService } from '../settings/settings.service';
import { ApiTokenService } from '../api-tokens/api-token.service';
import { AiService } from '../ai/ai.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';

@Controller('v2')
@UseGuards(JwtAuthGuard)
export class ConsoleV2Controller {
  constructor(
    private readonly actorService: ActorService,
    private readonly issueService: IssueService,
    private readonly reviewService: ReviewService,
    private readonly runService: RunService,
    private readonly workspaceService: WorkspaceService,
    private readonly webhookService: WebhookService,
    private readonly bookmarkService: BookmarkService,
    private readonly notificationService: NotificationService,
    private readonly billingService: BillingService,
    private readonly settingsService: SettingsService,
    private readonly apiTokenService: ApiTokenService,
    private readonly aiService: AiService,
  ) {}

  // ==================== Webhooks ====================

  /** GET /v2/webhooks?actorId&offset&limit */
  @Get('webhooks')
  async listWebhooks(
    @Query('actorId') actorId?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.webhookService.getWebhookList(actorId, { offset: offsetNum, limit: limitNum });
    const total = await this.webhookService.getWebhookCount(actorId);
    return { data: { items: items.map((w) => this.toV2Webhook(w)), total, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length } };
  }

  /** POST /v2/webhooks — 创建 webhook */
  @Post('webhooks')
  async createWebhook(@Body() body: any, @Req() req: Request) {
    const user = (req as any).user;
    const webhook = await this.webhookService.createWebhook({
      userId: user?.userId,
      name: body.name,
      eventType: body.eventTypes?.[0] ?? body.eventType,
      actorId: body.actorId,
      requestUrl: body.requestUrl ?? body.url,
      requestMethod: body.method,
      requestHeaders: body.headers,
      requestBody: body.payloadTemplate,
    });
    return { data: this.toV2Webhook(webhook) };
  }

  /** GET /v2/webhooks/{id} */
  @Get('webhooks/:id')
  async getWebhook(@Param('id') id: string) {
    const webhook = await this.webhookService.getWebhookById(id);
    if (!webhook) throw ApifyV2Error.notFound('WebhookNotFound', `Webhook ${id} not found`);
    return { data: this.toV2Webhook(webhook) };
  }

  /** PUT /v2/webhooks/{id} */
  @Put('webhooks/:id')
  async updateWebhook(@Param('id') id: string, @Body() body: any) {
    const webhook = await this.webhookService.updateWebhook(id, {
      name: body.name,
      eventType: body.eventTypes?.[0],
      actorId: body.actorId,
      url: body.url,
      method: body.method,
      headers: body.headers,
      isEnabled: body.isEnabled,
    });
    if (!webhook) throw ApifyV2Error.notFound('WebhookNotFound', `Webhook ${id} not found`);
    return { data: this.toV2Webhook(webhook) };
  }

  /** DELETE /v2/webhooks/{id} */
  @Delete('webhooks/:id')
  async deleteWebhook(@Param('id') id: string) {
    const deleted = await this.webhookService.deleteWebhook(id);
    if (!deleted) throw ApifyV2Error.notFound('WebhookNotFound', `Webhook ${id} not found`);
    return { data: { id } };
  }

  /** POST /v2/webhooks/{id}/test — 测试投递 */
  @Post('webhooks/:id/test')
  async testWebhook(@Param('id') id: string) {
    const result = await this.webhookService.sendTest(id);
    return { data: result };
  }

  private toV2Webhook(w: any): Record<string, unknown> {
    return {
      id: w.id,
      name: w.name ?? '',
      url: w.url ?? '',
      method: w.method ?? 'POST',
      headers: w.headers ?? {},
      eventTypes: [w.eventType ?? 'ACTOR.RUN.SUCCEEDED'],
      isAdHoc: false,
      actorId: w.actorId || null,
      condition: w.condition ?? {},
      isEnabled: w.isEnabled !== false,
      createdAt: w.createdAt || null,
      modifiedAt: w.updatedAt || null,
      lastDispatch: w.lastDispatch ?? null,
      lastDispatchStatus: w.lastDispatchStatus ?? null,
      stats: { dispatches: w.dispatchCount ?? 0 },
    };
  }

  // ==================== Builds / Versions / Env Vars ====================

  /** POST /v2/acts/{id}/builds — 触发构建 */
  @Post(['acts/:id/builds', 'actors/:id/builds'])
  async createBuild(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    const build = await this.actorService.buildActor(id);
    return {
      data: {
        id: `build_${Date.now()}`,
        actorId: id,
        status: 'SUCCEEDED',
        buildNumber: `0.0.${Date.now()}`,
        version: String(actor.version ?? 1),
        finishedAt: new Date().toISOString(),
      },
    };
  }

  /** GET /v2/acts/{id}/builds — 构建列表 */
  @Get(['acts/:id/builds', 'actors/:id/builds'])
  async listBuilds(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    return { data: { items: [], total: 0, offset: 0, limit: null, desc: false, count: 0 } };
  }

  /** GET /v2/acts/{id}/versions — 版本列表 */
  @Get(['acts/:id/versions', 'actors/:id/versions'])
  async listVersions(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    const versions = await this.actorService.getActorVersions(id);
    return {
      data: {
        items: versions.map((v) => ({
          version: String(v.version),
          changeNote: v.change_note ?? '',
          createdAt: v.created_at || null,
        })),
        total: versions.length,
        offset: 0,
        limit: null,
        desc: false,
        count: versions.length,
      },
    };
  }

  /** GET /v2/acts/{id}/env-vars — 环境变量（当前返回空列表） */
  @Get(['acts/:id/env-vars', 'actors/:id/env-vars'])
  async listEnvVars(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    return { data: { items: [], total: 0, offset: 0, limit: null, desc: false, count: 0 } };
  }

  // ==================== Store ====================

  /** GET /v2/store — Store 列表（返回全部 actor） */
  @Get('store')
  async store(@Query('offset') offset?: string, @Query('limit') limit?: string) {
    const offsetNum = Number(offset) || 0;
    const limitNum = limit !== undefined && limit !== '' ? Number(limit) : undefined;
    const items = await this.actorService.getActorList({ offset: offsetNum, limit: limitNum });
    return { data: { items, total: items.length, offset: offsetNum, limit: limitNum ?? null, desc: false, count: items.length } };
  }

  // ==================== Users ====================

  /** GET /v2/users/{id} — 用户信息（id 暂仅支持 me，返回当前登录用户） */
  @Get('users/:id')
  async getUser(@Param('id') id: string, @Req() req: Request) {
    const user = (req as any).user as { userId: string; username?: string; role?: string };
    if (id !== 'me') throw ApifyV2Error.notFound('UserNotFound', `User ${id} not found`);
    return {
      data: {
        id: user.userId,
        username: user.username ?? '',
        profile: { bio: '', website: '' },
        settings: {},
      },
    };
  }

  /** GET /v2/users/me/usage — 本月用量（简化） */
  @Get('users/me/usage')
  async usage(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const billing = await this.billingService.getBilling(user.userId);
    return {
      data: {
        usage: billing?.usageBreakdown ?? [],
        total: billing?.currentUsage ?? 0,
        limit: billing?.plan?.limits?.computeUnits ?? 0,
      },
    };
  }

  /** GET /v2/users/me/limits — 资源限制 */
  @Get('users/me/limits')
  async limits(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const billing = await this.billingService.getBilling(user.userId);
    return {
      data: {
        dailyComputeUnits: billing?.plan?.limits?.dailyComputeUnits ?? 0,
        monthlyComputeUnits: billing?.plan?.limits?.computeUnits ?? 0,
        monthlyResidentialProxyGb: 0,
      },
    };
  }

  // ==================== Source Files（workspace CRUD 扩展） ====================

  /** GET /v2/acts/{id}/source-files?action=tree|file&path= — 源码文件树/内容 */
  @Get(['acts/:id/source-files', 'actors/:id/source-files'])
  async getSourceFiles(
    @Param('id') id: string,
    @Query('action') action?: string,
    @Query('path') filePath?: string,
  ) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    await this.workspaceService.ensureWorkspace(id);
    if (action === 'file') {
      if (!filePath) throw ApifyV2Error.invalidInput('path query parameter is required');
      const content = await this.workspaceService.readFile(id, filePath);
      return { data: { path: filePath, content } };
    }
    const tree = await this.workspaceService.getTree(id);
    return { data: { tree } };
  }

  /** PUT /v2/acts/{id}/source-files?path= — 写文件/建目录（body: { content, isDirectory }） */
  @Put(['acts/:id/source-files', 'actors/:id/source-files'])
  async putSourceFile(
    @Param('id') id: string,
    @Query('path') filePath: string,
    @Body() body: any,
  ) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    if (!filePath) throw ApifyV2Error.invalidInput('path query parameter is required');
    await this.workspaceService.writeFile(id, filePath, body?.content ?? '', body?.isDirectory);
    return { data: { path: filePath } };
  }

  /** DELETE /v2/acts/{id}/source-files?path= — 删除文件 */
  @Delete(['acts/:id/source-files', 'actors/:id/source-files'])
  async deleteSourceFile(@Param('id') id: string, @Query('path') filePath: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    if (!filePath) throw ApifyV2Error.invalidInput('path query parameter is required');
    await this.workspaceService.deleteFile(id, filePath);
    return { data: { path: filePath } };
  }

  // ==================== AI 生成 ====================

  /** POST /v2/ai/generate — AI 生成 Actor 代码 */
  @Post('ai/generate')
  async aiGenerate(@Body() body: any) {
    if (!body?.prompt) throw ApifyV2Error.invalidInput('prompt is required');
    const result = await this.aiService.generateCode(
      body.prompt,
      body.currentCode,
      body.inputSchema,
      body.targetUrl,
    );
    return { data: { code: result.code, explanation: result.explanation, inputSchema: result.inputSchema } };
  }

  // ==================== Logs（LogClient.stream 使用） ====================

  /** GET /v2/logs/{runId}?stream=true&raw=true — 纯文本日志流（StreamedLog 按 ISO 时间戳切行） */
  @Get('logs/:runId')
  async getLog(
    @Res() res: any,
    @Param('runId') runId: string,
    @Query('stream') stream?: string,
  ) {
    const run = await this.runService.getRunById(runId);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${runId} not found`);
    const logs = await this.runService.getRunLogs(runId, {});
    const lines = logs.map((l) => `[${l.timestamp}] ${l.level.toUpperCase()} ${l.message}`);
    if (stream === 'true') {
      res.set('content-type', 'text/plain; charset=utf-8');
      return res.send(lines.join('\n') + (lines.length ? '\n' : ''));
    }
    // @Res() 注入后 Nest 不自动发送返回值，需显式 res.json
    return res.json({ data: lines.join('\n') });
  }

  // ==================== SSE 日志流 ====================

  /** GET /v2/actor-runs/{id}/log/stream — SSE 实时日志（自托管扩展，前端 use-sse-log 使用） */
  @Sse('actor-runs/:id/log/stream')
  async streamLog(@Param('id') id: string): Promise<Observable<any>> {
    const run = await this.runService.getRunById(id);
    if (!run) throw ApifyV2Error.notFound('ActorRunNotFound', `Run ${id} not found`);
    const logBus = this.runService.getLogBus();
    const TERMINAL = new Set(['succeeded', 'failed', 'aborted', 'timeout']);

    const [history] = await Promise.all([this.runService.getRunLogs(id).catch(() => [])]);

    return new Observable((subscriber) => {
      for (const log of history) {
        subscriber.next({ data: JSON.stringify({ type: 'log', ...log }) });
      }
      if (TERMINAL.has(run.status)) {
        subscriber.next({ data: JSON.stringify({ type: 'done', status: run.status }) });
        subscriber.complete();
        return;
      }
      const onLog = (entry: any) => subscriber.next({ data: JSON.stringify({ type: 'log', ...entry }) });
      const onStatus = (status: string, payload: any) => {
        subscriber.next({ data: JSON.stringify({ type: 'status', status, ...payload }) });
        if (TERMINAL.has(status)) {
          subscriber.next({ data: JSON.stringify({ type: 'done', status }) });
          subscriber.complete();
        }
      };
      const unsubscribeLog = logBus.subscribe(id, onLog);
      const unsubscribeStatus = logBus.subscribeStatus(id, onStatus);
      return () => {
        unsubscribeLog();
        unsubscribeStatus();
      };
    });
  }

  // ==================== Bookmarks ====================

  @Get('bookmarks')
  async listBookmarks(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const items = await this.bookmarkService.getBookmarks(user.userId);
    return { data: { items, total: items.length, offset: 0, limit: null, desc: false, count: items.length } };
  }

  @Post('bookmarks')
  async addBookmark(@Req() req: Request, @Body() body: any) {
    const user = (req as any).user as { userId: string };
    if (!body?.actorId) throw ApifyV2Error.invalidInput('actorId is required');
    await this.bookmarkService.addBookmark(user.userId, body.actorId);
    return { data: { actorId: body.actorId } };
  }

  @Delete('bookmarks/:actorId')
  async removeBookmark(@Req() req: Request, @Param('actorId') actorId: string) {
    const user = (req as any).user as { userId: string };
    await this.bookmarkService.removeBookmark(user.userId, actorId);
    return { data: { actorId } };
  }

  // ==================== Issues / Reviews ====================

  @Get(['acts/:id/issues', 'actors/:id/issues'])
  async listIssues(@Param('id') id: string, @Query('status') status?: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    const items = await this.issueService.getIssueList(id, status ?? 'open');
    return { data: { items, total: items.length, offset: 0, limit: null, desc: false, count: items.length } };
  }

  @Post(['acts/:id/issues', 'actors/:id/issues'])
  async createIssue(@Param('id') id: string, @Body() body: any) {
    const issue = await this.issueService.createIssue({
      actorId: id,
      title: body?.title ?? '未命名问题',
      severity: body?.severity,
      description: body?.description,
      reporter: body?.reporter,
    });
    return { data: issue };
  }

  @Patch(['acts/:id/issues/:issueId/status', 'actors/:id/issues/:issueId/status'])
  async updateIssueStatus(@Param('issueId') issueId: string, @Body() body: any) {
    await this.issueService.updateIssueStatus(issueId, body?.status ?? 'open');
    return { data: { id: issueId, status: body?.status } };
  }

  @Delete(['acts/:id/issues/:issueId', 'actors/:id/issues/:issueId'])
  async deleteIssue(@Param('issueId') issueId: string) {
    await this.issueService.deleteIssue(issueId);
    return { data: { id: issueId } };
  }

  @Get(['acts/:id/reviews', 'actors/:id/reviews'])
  async listReviews(@Param('id') id: string) {
    const actor = await this.actorService.getActorById(id);
    if (!actor) throw ApifyV2Error.notFound('ActorNotFound', `Actor ${id} not found`);
    const items = await this.reviewService.getReviewList(id);
    const stats = await this.reviewService.getReviewStats(id);
    return { data: { items, stats } };
  }

  @Post(['acts/:id/reviews', 'actors/:id/reviews'])
  async createReview(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const user = (req as any).user as { userId: string; username?: string };
    const review = await this.reviewService.createReview({
      actorId: id,
      author: body?.author ?? user?.username ?? '匿名',
      rating: body?.rating ?? 5,
      text: body?.text ?? '',
    });
    return { data: review };
  }

  // ==================== 其他 Console 资源 ====================

  @Get('messages')
  async messages() {
    return { data: { items: [], total: 0, offset: 0, limit: null, desc: false, count: 0 } };
  }

  @Get('notification-preferences')
  async getNotificationPrefs(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const prefs = await this.notificationService.getNotificationPreferences(user.userId);
    return { data: prefs };
  }

  @Put('notification-preferences')
  async updateNotificationPrefs(@Req() req: Request, @Body() body: Record<string, boolean>) {
    const user = (req as any).user as { userId: string };
    await this.notificationService.updateNotificationPreferences(user.userId, body ?? {});
    return { data: body ?? {} };
  }

  @Get('stats')
  async stats() {
    return { data: await this.runService.getApifyStats() };
  }

  @Get('stats/daily-runs')
  async dailyRuns(@Query('days') days?: string) {
    const items = await this.runService.getDailyRunStats(Number(days) || 14);
    return { data: { items } };
  }

  @Get('proxies')
  async proxies() {
    return { data: { items: [], total: 0, offset: 0, limit: null, desc: false, count: 0 } };
  }

  @Get('billing')
  async billing(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const billing = await this.billingService.getBilling(user.userId);
    return { data: billing };
  }

  @Get('settings/workspace')
  async getWorkspaceConfig() {
    return { data: await this.settingsService.getWorkspaceConfig() };
  }

  @Put('settings/workspace')
  async updateWorkspaceConfig(@Body() body: any) {
    return { data: await this.settingsService.updateWorkspaceConfig(body ?? {}) };
  }

  @Get('actor-templates')
  async actorTemplates() {
    return { data: { items: (this.actorService.constructor as any).ACTOR_TEMPLATES ?? [] } };
  }

  @Get('api-tokens')
  async listTokens(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const items = await this.apiTokenService.getTokenList(user.userId);
    return { data: { items, total: items.length, offset: 0, limit: null, desc: false, count: items.length } };
  }

  @Post('api-tokens')
  async createToken(@Req() req: Request, @Body() body: any) {
    const user = (req as any).user as { userId: string };
    const token = await this.apiTokenService.createApiToken({
      userId: user.userId,
      name: body?.name ?? 'API Token',
      scopes: body?.scopes,
    });
    return { data: token };
  }

  @Delete('api-tokens/:id')
  async deleteToken(@Req() req: Request, @Param('id') id: string) {
    const user = (req as any).user as { userId: string };
    await this.apiTokenService.deleteApiToken(id, user.userId);
    return { data: { id } };
  }
}
