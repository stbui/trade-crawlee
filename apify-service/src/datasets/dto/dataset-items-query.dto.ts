import { IsOptional, IsNumber, Min } from 'class-validator';

export class DatasetItemsQueryDto {
  @IsOptional() @IsNumber() @Min(0) offset?: number;
  @IsOptional() @IsNumber() @Min(1) limit?: number;
}
