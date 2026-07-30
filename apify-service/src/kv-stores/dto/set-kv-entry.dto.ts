import { IsString, IsOptional } from 'class-validator';

export class SetKvEntryDto {
  @IsString() storeId!: string;
  @IsString() storeName!: string;
  @IsOptional() @IsString() actorId?: string;
  @IsString() key!: string;
  @IsString() value!: string;
  @IsOptional() @IsString() contentType?: string;
}
