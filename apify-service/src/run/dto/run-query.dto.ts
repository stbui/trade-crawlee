import { IsString, IsOptional, IsNumber, Min } from 'class-validator';

export class RunQueryDto {
  @IsOptional() @IsString() actorId?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsNumber() @Min(0) offset?: number;
  @IsOptional() @IsNumber() @Min(1) limit?: number;
  @IsOptional() @IsNumber() days?: number;
}
