/**
 * AI 模块 DTO
 */

import { IsString, IsOptional, IsObject, MinLength } from 'class-validator';

export class GenerateCodeDto {
  @IsOptional() @IsString() currentCode?: string;
  @IsString() @MinLength(1) prompt!: string;
  @IsOptional() @IsObject() inputSchema?: Record<string, unknown>;
}
