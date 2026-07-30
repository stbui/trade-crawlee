import { IsOptional, IsObject, IsArray } from 'class-validator';

export class AppendDatasetItemDto {
  @IsOptional() @IsObject() data?: Record<string, unknown>;
  @IsOptional() @IsArray() items?: Record<string, unknown>[];
}
