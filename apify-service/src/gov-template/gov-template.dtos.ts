/**
 * 政务平台模板 DTO
 */
import { IsOptional, IsString } from 'class-validator';

export class InstantiateGovDto {
  /** 站点域名（可带协议/路径，如 czggzy.czs.gov.cn 或 https://xx.gov.cn/zwgk/） */
  @IsString() domain!: string;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
}
