/**
 * 书签模块 DTO
 */

import { IsString, MinLength } from 'class-validator';

export class AddBookmarkDto {
  @IsString() @MinLength(1) actorId!: string;
}
