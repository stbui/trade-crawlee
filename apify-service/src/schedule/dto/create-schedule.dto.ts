/**
 * 创建调度 DTO
 */
import { IsString, IsOptional, IsBoolean, IsArray, IsObject } from 'class-validator';

export class CreateScheduleDto {
  @IsString()
  name!: string;

  @IsString()
  actorId!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsObject()
  input?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  cronExpression?: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  isExclusive?: boolean;

  @IsOptional()
  @IsArray()
  actions?: any[];
}
