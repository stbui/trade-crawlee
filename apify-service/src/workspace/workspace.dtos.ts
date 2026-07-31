/**
 * 工作区模块 DTO
 */

import { IsString, IsOptional, IsBoolean } from 'class-validator';

export class PutFileDto {
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsBoolean() isDirectory?: boolean;
}
