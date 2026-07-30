import { IsOptional, IsBoolean, IsArray, IsString } from 'class-validator';

export class CleanDatasetDto {
  @IsOptional() @IsBoolean() clean?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) fields?: string[];
  @IsOptional() @IsBoolean() removeMissing?: boolean;
}
