import { IsString, IsOptional } from 'class-validator';

export class RequestQueueQueryDto {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() offset?: string;
  @IsOptional() @IsString() limit?: string;
}
