import { IsOptional, IsString } from 'class-validator';

export class ControlRunDto {
  @IsOptional() @IsString() action?: string;
}
