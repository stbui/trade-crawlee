/**
 * 创建 Webhook DTO
 */
import { IsString, IsOptional, IsBoolean, IsObject } from 'class-validator';

export class CreateWebhookDto {
  @IsString()
  name!: string;

  @IsString()
  actorId!: string;

  @IsString()
  eventType!: string;

  @IsString()
  requestUrl!: string;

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
