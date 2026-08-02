import { Type } from 'class-transformer';
import { IsArray, IsNumber, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator';

/** 单条批量入队请求（字段与 AddRequestDto 对齐） */
export class BatchRequestItemDto {
  @IsString() url!: string;
  @IsOptional() @IsString() uniqueKey?: string;
  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsObject() headers?: Record<string, unknown>;
  @IsOptional() @IsString() payload?: string;
  @IsOptional() @IsNumber() priority?: number;
  @IsOptional() @IsNumber() maxRetries?: number;
}

/** POST /api/request-queues/:id/batch — 批量添加请求 */
export class BatchAddRequestsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchRequestItemDto)
  requests!: BatchRequestItemDto[];
}
