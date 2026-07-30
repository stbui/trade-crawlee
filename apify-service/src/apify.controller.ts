/**
 * Apify 主控制器
 *
 * 处理顶层常规路由：索引 / 消息 / 模板 / HTTP 测试
 *
 * 前缀: api
 */
import {
  Controller, Get, Post, Body,
  UseGuards, Logger,
} from '@nestjs/common';
import { AppService } from './app.service';
import { ActorService } from './actor/actor.service';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { User, AuthUser } from './common/decorators/user.decorator';

@Controller()
export class ApifyController {
  private readonly logger = new Logger(ApifyController.name);

  constructor(private readonly appService: AppService) {}

  /** GET /api — API 索引 */
  @Get()
  async index() { return this.appService.getIndex(); }

  /** GET /api/messages — 聚合通知消息 */
  @Get('messages')
  @UseGuards(JwtAuthGuard)
  async messages(@User() user: AuthUser) { return this.appService.getMessages(user.userId); }

  /** GET /api/actor-templates — Actor 模板列表 */
  @Get('actor-templates')
  async actorTemplates() { return { items: ActorService.ACTOR_TEMPLATES }; }

  /** POST /api/test-http-request — 测试 HTTP 请求 */
  @Post('test-http-request')
  async testHttpRequest(@Body() body: any) { return this.appService.testHttpRequest(body); }
}
