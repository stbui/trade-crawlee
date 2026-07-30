import { IsString, IsOptional } from 'class-validator';

export class KvStoreQueryDto {
  @IsOptional() @IsString() actorId?: string;
  @IsOptional() @IsString() key?: string;
}
