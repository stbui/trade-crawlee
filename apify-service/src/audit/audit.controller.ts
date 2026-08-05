/**
 * 审计日志控制器
 *
 * GET /api/audit — 查询审计日志（admin）
 */

import {
  Controller, Get, Query, UseGuards, DefaultValuePipe, ParseIntPipe,
} from '@nestjs/common';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';

@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** GET /api/audit — 审计日志列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('audit:read')
  async list(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('action') action?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = ((page ?? 1) - 1) * (pageSize ?? 50);
    return this.audit.list({ entityType, entityId, action, offset, limit: pageSize });
  }
}
