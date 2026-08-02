/**
 * Apify API v2 — Users 资源（认证端点）
 *
 * 自托管扩展：POST /v2/users/login、POST /v2/users/register（官方无注册端点）
 * 官方风格：GET /v2/users/me（用户信息）、PUT /v2/users/me
 *
 * 认证：login/register 公开；me 需 Bearer token（JwtAuthGuard）
 */
import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApifyV2Error } from './apify-v2.error';

@Controller('v2/users')
export class UsersV2Controller {
  constructor(private readonly authService: AuthService) {}

  /** POST /v2/users/login — 登录（{ username|email, password } → { token, user }） */
  @Post('login')
  async login(@Body() body: any) {
    if (!body?.password) throw ApifyV2Error.invalidInput('Password is required');
    const username = body.username || body.email;
    if (!username) throw ApifyV2Error.invalidInput('Username or email is required');
    try {
      const result = await this.authService.login(username, body.password);
      return { data: result };
    } catch {
      throw ApifyV2Error.notFound('Unauthorized', 'Invalid username or password');
    }
  }

  /** POST /v2/users/register — 注册（{ username, email, password }） */
  @Post('register')
  async register(@Body() body: any) {
    if (!body?.username || !body?.password) {
      throw ApifyV2Error.invalidInput('Username and password are required');
    }
    try {
      const result = await this.authService.register(body.username, body.email ?? '', body.password);
      return { data: result };
    } catch {
      throw ApifyV2Error.notFound('Conflict', 'Username already exists');
    }
  }

  /** GET /v2/users/me — 当前用户信息 */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: Request) {
    const user = (req as any).user as { userId: string };
    const info = await this.authService.me(user.userId);
    return { data: info };
  }

  /** PUT /v2/users/me — 更新当前用户信息 */
  @Put('me')
  @UseGuards(JwtAuthGuard)
  async updateMe(@Req() req: Request, @Body() body: any) {
    const user = (req as any).user as { userId: string };
    // 当前仅支持展示更新（email/username 变更在 auth service 中补充）
    const info = await this.authService.me(user.userId);
    return { data: { ...info, ...(body ?? {}) } };
  }
}
