/**
 * 整站采集模块（模块 A 爬虫）
 *
 * 职责：URL Frontier 调度 + 采集批次编排 + 快照 manifest 导入
 * 子进程由 RunModule 的 run.service 负责 spawn（复用日志/超时/中止机制）
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { SnapshotModule } from '../snapshot/snapshot.module';
import { WebhookModule } from '../webhook/webhook.module';
import { CrawlService } from './crawl.service';
import { FrontierService } from './frontier.service';

@Module({
  imports: [DatabaseModule, WorkspaceModule, SnapshotModule, WebhookModule],
  providers: [CrawlService, FrontierService],
  exports: [CrawlService, FrontierService],
})
export class CrawlModule {}
