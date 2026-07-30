/**
 * 更新任务 DTO
 */
import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
  IsNumber,
} from 'class-validator';

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsObject()
  input?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  scheduleId?: string;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsNumber()
  totalRuns?: number;

  @IsOptional()
  @IsString()
  lastRunAt?: string;

  @IsOptional()
  @IsString()
  lastRunStatus?: string;
}
