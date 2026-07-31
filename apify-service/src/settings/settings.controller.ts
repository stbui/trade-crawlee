/**
 * 系统设置控制器
 *
 * 前缀: api/settings
 * 提供系统级配置的读写接口（仅 admin 角色可写）
 */
import {
  Controller, Get, Put, Body, UseGuards, ForbiddenException, Logger,
} from '@nestjs/common';
import { SettingsService } from './settings.service';
import { UpdateWorkspaceConfigDto } from './settings.dtos';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { User, AuthUser } from '../common/decorators/user.decorator';

@Controller('settings')
export class SettingsController {
  private readonly logger = new Logger(SettingsController.name);

  constructor(private readonly settingsService: SettingsService) {}

  /** GET /api/settings/workspace — 获取工作区配置 */
  @Get('workspace')
  @UseGuards(JwtAuthGuard)
  async getWorkspaceConfig() {
    return this.settingsService.getWorkspaceConfig();
  }

  /** PUT /api/settings/workspace — 更新工作区配置（仅 admin） */
  @Put('workspace')
  @UseGuards(JwtAuthGuard)
  async updateWorkspaceConfig(
    @User() user: AuthUser,
    @Body() body: UpdateWorkspaceConfigDto,
  ) {
    if (user.role !== 'admin') {
      throw new ForbiddenException('仅管理员可修改系统配置');
    }

    const current = await this.settingsService.getWorkspaceConfig();
    const updated = {
      workspaceDir: body.workspaceDir ?? current.workspaceDir,
      sdkPath: body.sdkPath ?? current.sdkPath,
    };
    return this.settingsService.updateWorkspaceConfig(updated);
  }
}
