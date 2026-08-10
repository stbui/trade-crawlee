/**
 * 离线解析模块（模块 B）
 *
 * 职责：读取本地快照 → parseRules 批量抽取 → 幂等写 dataset
 * 纯离线执行（零网络请求），依赖采集层快照产物
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SnapshotModule } from '../snapshot/snapshot.module';
import { CrawlModule } from '../crawl/crawl.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { AttachmentModule } from '../attachment/attachment.module';
import { TenderModule } from '../tender/tender.module';
import { ParseService } from './parse.service';

@Module({
  imports: [DatabaseModule, SnapshotModule, CrawlModule, DatasetsModule, AttachmentModule, TenderModule],
  providers: [ParseService],
  exports: [ParseService],
})
export class ParseModule {}
