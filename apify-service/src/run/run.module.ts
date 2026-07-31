/**
 * Run 模块
 *
 * 职责：运行管理 / 执行引擎 / 日志 / SSE 流
 */
import { Module } from '@nestjs/common';
import { RunController } from './run.controller';
import { RunService } from './run.service';
import { DatasetsModule } from '../datasets/datasets.module';
import { KvStoresModule } from '../kv-stores/kv-stores.module';
import { RequestQueuesModule } from '../request-queues/request-queues.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { ScraperModule } from '../scraper/scraper.module';
import { WebhookModule } from '../webhook/webhook.module';

@Module({
  imports: [DatasetsModule, KvStoresModule, RequestQueuesModule, WorkspaceModule, ScraperModule, WebhookModule],
  controllers: [RunController],
  providers: [RunService],
  exports: [RunService],
})
export class RunModule {}
