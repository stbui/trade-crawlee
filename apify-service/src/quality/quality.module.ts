/**
 * 政务平台：数据质量质检模块
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { QualityService } from './quality.service';

@Module({
  imports: [DatabaseModule],
  providers: [QualityService],
  exports: [QualityService],
})
export class QualityModule {}
