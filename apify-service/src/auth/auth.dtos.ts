/**
 * 认证模块 DTO
 */

import { IsString, IsEmail, MinLength } from 'class-validator';

export class LoginDto {
  @IsString() @MinLength(1) username!: string;
  @IsString() @MinLength(1) password!: string;
}

export class RegisterDto {
  @IsString() @MinLength(1) username!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(4) password!: string;
}
