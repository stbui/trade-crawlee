import { IsOptional, IsString, IsNumber, Min } from 'class-validator';

export class DatasetExportQueryDto {
  @IsOptional() @IsString() format?: string;
  @IsOptional() @IsString() fields?: string;
  @IsOptional() @IsNumber() @Min(0) offset?: number;
  @IsOptional() @IsNumber() @Min(1) limit?: number;
}
