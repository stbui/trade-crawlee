/**
 * API Token 控制器
 *
 * 前缀: api/tokens
 */
import { Controller, Get, Post, Delete, Param, Body, UseGuards, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { ApiTokenService } from './api-token.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';
import { User, AuthUser } from '../common/decorators/user.decorator';

@Controller('tokens')
export class ApiTokensController {
  private readonly logger = new Logger(ApiTokensController.name);

  constructor(private readonly apiTokenService: ApiTokenService) {}

  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('tokens:read')
  async list(@User() user: AuthUser) {
    const [tokens, total] = await Promise.all([
      this.apiTokenService.getTokenList(user.userId),
      this.apiTokenService.getTokenCount(user.userId),
    ]);
    return { items: tokens.map((t: any) => ({ id: t.id, name: t.name, scopes: t.scopes, token: `tok_****${(t.token || '').slice(-4)}`, status: t.status, expiresAt: t.expires_at || t.expiresAt || '', lastUsedAt: t.last_used_at || t.lastUsedAt || '', createdAt: t.created_at || t.createdAt || '' })), total };
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('tokens:write')
  async create(@User() user: AuthUser, @Body() body: { name: string; scopes?: string; expiresAt?: string }) {
    if (!body.name) throw new BadRequestException('Token 名称不能为空');
    return this.apiTokenService.createApiToken({ name: body.name, userId: user.userId, scopes: body.scopes, expiresAt: body.expiresAt });
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('tokens:write')
  async delete(@User() user: AuthUser, @Param('id') id: string) {
    const ok = await this.apiTokenService.deleteApiToken(id, user.userId);
    if (!ok) throw new NotFoundException('Token 不存在');
    return null;
  }
}
