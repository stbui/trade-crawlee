import { IsString, IsOptional, IsObject, IsNumber } from 'class-validator';

export class AddRequestDto {
  @IsString() url!: string;
  @IsOptional() @IsString() uniqueKey?: string;
  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsObject() headers?: Record<string, unknown>;
  @IsOptional() @IsString() payload?: string;
  @IsOptional() @IsNumber() priority?: number;
}
