/**
 * Webhook 控制器
 *
 * 前缀: api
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
  UseGuards,
  Logger,
  BadRequestException,
  NotFoundException,
  DefaultValuePipe,
  ParseIntPipe,
} from '@nestjs/common';
import { WebhookService } from './webhook.service';
import { CreateWebhookDto } from './dto/create-webhook.dto';
import { UpdateWebhookDto } from './dto/update-webhook.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(private readonly svc: WebhookService) {}

  /** GET /api/webhook — Webhook 列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('webhooks:read')
  async list(
    @Query('actorId') actorId?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [items, total] = await Promise.all([
      this.svc.getWebhookList(actorId, { offset, limit: pageSize }),
      this.svc.getWebhookCount(actorId),
    ]);
    return { items, total, page, pageSize };
  }

  /** POST /api/webhook — 创建 Webhook */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('webhooks:write')
  async create(@Body() body: CreateWebhookDto) {
    const { name, actorId, eventType, requestUrl, requestMethod, requestHeaders, requestBody, isEnabled } = body;
    if (!name || !actorId || !eventType || !requestUrl) {
      throw new BadRequestException('缺少必填字段: name, actorId, eventType, requestUrl');
    }
    if (!/^https?:\/\//i.test(requestUrl)) {
      throw new BadRequestException('requestUrl 必须以 http:// 或 https:// 开头');
    }
    return this.svc.createWebhook({ name, actorId, eventType, requestUrl, requestMethod, requestHeaders, requestBody, isEnabled });
  }

  /** GET /api/webhook/:id — Webhook 详情 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('webhooks:read')
  async getById(@Param('id') id: string) {
    const webhook = await this.svc.getWebhookById(id);
    if (!webhook) throw new NotFoundException('Webhook 不存在');
    return webhook;
  }

  /** PUT /api/webhook/:id — 更新 Webhook */
  @Put(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('webhooks:write')
  async update(@Param('id') id: string, @Body() body: UpdateWebhookDto) {
    const webhook = await this.svc.updateWebhook(id, body);
    if (!webhook) throw new NotFoundException('Webhook 不存在');
    return webhook;
  }

  /** DELETE /api/webhook/:id — 删除 Webhook */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('webhooks:write')
  async delete(@Param('id') id: string) {
    await this.svc.deleteWebhook(id);
    return null;
  }

  /** POST /api/webhook/:id/test — 发送测试事件（真实发送，返回状态码与响应体摘要） */
  @Post(':id/test')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('webhooks:write')
  async test(@Param('id') id: string) {
    const webhook = await this.svc.getWebhookById(id);
    if (!webhook) throw new NotFoundException('Webhook 不存在');
    return this.svc.sendTest(id);
  }
}
