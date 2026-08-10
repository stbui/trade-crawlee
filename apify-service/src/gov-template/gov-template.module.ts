/**
 * 政务平台：场景模板模块（配置中心）
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CrawlerModule } from '../crawler/crawler.module';
import { CrawlModule } from '../crawl/crawl.module';
import { GovTemplateService } from './gov-template.service';
import { GovOverviewService } from './gov-overview.service';

@Module({
  imports: [DatabaseModule, CrawlerModule, CrawlModule],
  providers: [GovTemplateService, GovOverviewService],
  exports: [GovTemplateService, GovOverviewService],
})
export class GovTemplateModule {}
