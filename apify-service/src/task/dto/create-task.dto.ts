/**
 * 创建任务 DTO
 */
import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
} from 'class-validator';

export class CreateTaskDto {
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
  scheduleId?: string;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}
