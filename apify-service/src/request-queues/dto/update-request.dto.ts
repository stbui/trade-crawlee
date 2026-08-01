import { IsString, IsOptional, IsObject, IsNumber, IsArray, IsBoolean } from 'class-validator';

/**
 * 更新请求队列条目（Crawlee StorageClient 适配用）
 *
 * - 带 handledAt → 标记为已处理（等同 mark-handled）
 * - 不带 handledAt → 回 pending 并更新字段（等同 reclaim + 字段更新）
 */
export class UpdateRequestDto {
  @IsOptional() @IsString() url?: string;
  @IsOptional() @IsString() uniqueKey?: string;
  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsObject() headers?: Record<string, unknown>;
  @IsOptional() @IsString() payload?: string;
  @IsOptional() @IsNumber() priority?: number;
  @IsOptional() @IsNumber() retryCount?: number;
  @IsOptional() @IsNumber() maxRetries?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) errorMessages?: string[];
  @IsOptional() @IsString() handledAt?: string;
  @IsOptional() @IsBoolean() noRetry?: boolean;
}
