import { IsOptional, IsString, IsNumber, Min } from 'class-validator';

export class RunLogQueryDto {
  @IsOptional() @IsString() level?: string;
  @IsOptional() @IsNumber() @Min(0) offset?: number;
  @IsOptional() @IsNumber() @Min(1) limit?: number;
}
