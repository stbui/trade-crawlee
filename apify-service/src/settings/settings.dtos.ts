/**
 * 设置模块 DTO
 */

import { IsString, IsOptional } from 'class-validator';

export class UpdateWorkspaceConfigDto {
  @IsOptional() @IsString() workspaceDir?: string;
  @IsOptional() @IsString() sdkPath?: string;
}
