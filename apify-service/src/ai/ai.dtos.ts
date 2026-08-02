/**
 * AI 模块 DTO
 */

import { IsString, IsOptional, IsObject, MinLength, IsUrl } from 'class-validator';

export class GenerateCodeDto {
  @IsOptional() @IsString() currentCode?: string;
  @IsString() @MinLength(1) prompt!: string;
  @IsOptional() @IsObject() inputSchema?: Record<string, unknown>;
  /** 目标网页地址：提供时服务端先抓取页面分析结构，再生成匹配的采集代码 */
  @IsOptional()
  @IsUrl({ require_tld: false }, { message: 'targetUrl 必须是合法的 http/https URL' })
  targetUrl?: string;
}
