/**
 * 爬虫模块（整站采集独立实体）
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SnapshotModule } from '../snapshot/snapshot.module';
import { CrawlerService } from './crawler.service';

@Module({
  imports: [DatabaseModule, SnapshotModule],
  providers: [CrawlerService],
  exports: [CrawlerService],
})
export class CrawlerModule {}
