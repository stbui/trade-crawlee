/**
 * API Token 模块 DTO
 */

import { IsString, IsOptional, MinLength } from 'class-validator';

export class CreateApiTokenDto {
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() scopes?: string;
  @IsOptional() @IsString() expiresAt?: string;
}
