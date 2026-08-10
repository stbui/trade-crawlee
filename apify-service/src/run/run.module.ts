/**
 * Run 模块
 *
 * 职责：运行管理 / 执行引擎 / 日志 / SSE 流
 */
import { Module } from '@nestjs/common';

import { RunService } from './run.service';
import { DatasetsModule } from '../datasets/datasets.module';
import { KvStoresModule } from '../kv-stores/kv-stores.module';
import { RequestQueuesModule } from '../request-queues/request-queues.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { ScraperModule } from '../scraper/scraper.module';
import { WebhookModule } from '../webhook/webhook.module';
import { CrawlModule } from '../crawl/crawl.module';
import { CrawlerModule } from '../crawler/crawler.module';
import { ParseModule } from '../parse/parse.module';
import { QualityModule } from '../quality/quality.module';

@Module({
  imports: [DatasetsModule, KvStoresModule, RequestQueuesModule, WorkspaceModule, ScraperModule, WebhookModule, CrawlModule, CrawlerModule, ParseModule, QualityModule],
  controllers: [],
  providers: [RunService],
  exports: [RunService],
})
export class RunModule {}
