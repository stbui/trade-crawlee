import { IsOptional, IsObject, IsString } from 'class-validator';

export class ExecuteActorDto {
  @IsOptional() @IsObject() input?: Record<string, unknown>;
  @IsOptional() @IsString() triggerType?: string;
}
