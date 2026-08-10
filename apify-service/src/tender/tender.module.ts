/**
 * 招投标垂直模块（公告索引/项目关联/台账导出）
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { TenderIndexService } from './tender-index.service';

@Module({
  imports: [DatabaseModule],
  providers: [TenderIndexService],
  exports: [TenderIndexService],
})
export class TenderModule {}
