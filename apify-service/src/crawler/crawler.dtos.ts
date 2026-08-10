/**
 * 爬虫（整站采集）DTO
 */
import {
  IsString, IsOptional, IsArray, IsBoolean, IsNumber, Min, Max, IsObject,
} from 'class-validator';

export class CreateCrawlerDto {
  @IsString() name!: string;
  @IsOptional() @IsString() description?: string;
  @IsArray() @IsString({ each: true }) startUrls!: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) allowedDomains?: string[];
  @IsOptional() @IsString() sitemapUrl?: string;
  @IsOptional() @IsBoolean() respectRobots?: boolean;
  @IsOptional() @IsNumber() @Min(0) perHostDelayMs?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(50) maxConcurrency?: number;
  @IsOptional() @IsNumber() @Min(1) maxPagesPerRun?: number;
  @IsOptional() @IsNumber() @Min(1) refreshIntervalDays?: number;
  @IsOptional() @IsNumber() @Min(60) timeoutSec?: number;
  @IsOptional() @IsObject() retry?: { maxRetries?: number; statusCodes?: number[] };
  @IsOptional() @IsObject() snapshot?: { keepVersionsPerUrl?: number; maxAgeDays?: number; storeHeaders?: boolean };
  // 浏览器渲染配置（命中 urlPatterns 正则的 URL 走 Playwright 渲染快照）
  @IsOptional() @IsObject() browserConfig?: { urlPatterns?: string[] };
  @IsOptional() @IsArray() parseRules?: unknown[];
  @IsOptional() @IsArray() parseTasks?: unknown[];
  @IsOptional() @IsArray() categoryRules?: unknown[];
  @IsOptional() @IsArray() @IsString({ each: true }) proxyUrls?: string[];
  @IsOptional() @IsString() templateId?: string;
  @IsOptional() @IsArray() attachmentRules?: unknown[];
  @IsOptional() @IsObject() qualityThresholds?: Record<string, unknown>;
  @IsOptional() @IsString() region?: string;
  @IsOptional() @IsNumber() @Min(1) @Max(1024) attachmentMaxMb?: number;
  @IsOptional() @IsString() status?: string;
}

export class UpdateCrawlerDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) startUrls?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) allowedDomains?: string[];
  @IsOptional() @IsString() sitemapUrl?: string;
  @IsOptional() @IsBoolean() respectRobots?: boolean;
  @IsOptional() @IsNumber() @Min(0) perHostDelayMs?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(50) maxConcurrency?: number;
  @IsOptional() @IsNumber() @Min(1) maxPagesPerRun?: number;
  @IsOptional() @IsNumber() @Min(1) refreshIntervalDays?: number;
  @IsOptional() @IsNumber() @Min(60) timeoutSec?: number;
  @IsOptional() @IsObject() retry?: { maxRetries?: number; statusCodes?: number[] };
  @IsOptional() @IsObject() snapshot?: { keepVersionsPerUrl?: number; maxAgeDays?: number; storeHeaders?: boolean };
  // 浏览器渲染配置（命中 urlPatterns 正则的 URL 走 Playwright 渲染快照）
  @IsOptional() @IsObject() browserConfig?: { urlPatterns?: string[] };
  @IsOptional() @IsArray() parseRules?: unknown[];
  @IsOptional() @IsArray() parseTasks?: unknown[];
  @IsOptional() @IsArray() categoryRules?: unknown[];
  @IsOptional() @IsArray() @IsString({ each: true }) proxyUrls?: string[];
  @IsOptional() @IsString() templateId?: string;
  @IsOptional() @IsArray() attachmentRules?: unknown[];
  @IsOptional() @IsObject() qualityThresholds?: Record<string, unknown>;
  @IsOptional() @IsString() region?: string;
  @IsOptional() @IsNumber() @Min(1) @Max(1024) attachmentMaxMb?: number;
  @IsOptional() @IsString() status?: string;
}
