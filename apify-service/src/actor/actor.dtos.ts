/**
 * Actor 相关 DTO
 */

import {
  IsString, IsOptional, IsObject, IsArray, IsBoolean, IsNumber, Min, IsIn,
} from 'class-validator';
import { SOURCE_TYPES } from './engine-config';

export class CreateActorDto {
  @IsString() name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() icon?: string;
  @IsOptional() @IsObject() inputSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() datasetSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() outputSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() runConfig?: Record<string, unknown>;
  @IsOptional() @IsIn([...SOURCE_TYPES, 'cheerio']) sourceType?: string;
  @IsOptional() @IsString() sourceCode?: string;
  @IsOptional() @IsObject() httpTemplate?: Record<string, unknown>;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
}

export class UpdateActorDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() icon?: string;
  @IsOptional() @IsObject() inputSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() datasetSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() outputSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() runConfig?: Record<string, unknown>;
  @IsOptional() @IsIn([...SOURCE_TYPES, 'cheerio']) sourceType?: string;
  @IsOptional() @IsString() sourceCode?: string;
  @IsOptional() @IsObject() httpTemplate?: Record<string, unknown>;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsString() createdBy?: string;
}

export class ActorQueryDto {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsNumber() @Min(0) offset?: number;
  @IsOptional() @IsNumber() @Min(1) limit?: number;
}

export class BuildActorDto {
  @IsOptional() @IsBoolean() buildDocker?: boolean;
}

export class CreateIssueDto {
  @IsString() title!: string;
  @IsOptional() @IsString() severity?: string;
  @IsOptional() @IsString() description?: string;
}

export class UpdateIssueStatusDto {
  @IsString() status!: string;
}

export class CreateReviewDto {
  @IsNumber() @Min(1) rating!: number;
  @IsOptional() @IsString() text?: string;
  @IsOptional() @IsNumber() stars?: number;
  @IsOptional() @IsString() comment?: string;
}

export class RollbackVersionDto {
  @IsNumber() @Min(1) version!: number;
}
