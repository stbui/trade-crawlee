/**
 * 更新 Webhook DTO
 */
import { IsString, IsOptional, IsBoolean, IsObject } from 'class-validator';

export class UpdateWebhookDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  actorId?: string;

  @IsOptional()
  @IsString()
  eventType?: string;

  @IsOptional()
  @IsString()
  requestUrl?: string;

  @IsOptional()
  @IsString()
  requestMethod?: string;

  @IsOptional()
  @IsObject()
  requestHeaders?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  requestBody?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
