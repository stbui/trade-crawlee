import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { MetricsModule } from './metrics/metrics.module';
import { AuditModule } from './audit/audit.module';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';

import { ActorModule } from './actor/actor.module';
import { RunModule } from './run/run.module';
import { DatasetsModule } from './datasets/datasets.module';
import { KvStoresModule } from './kv-stores/kv-stores.module';
import { RequestQueuesModule } from './request-queues/request-queues.module';
import { ScheduleModule } from './schedule/schedule.module';
import { WebhookModule } from './webhook/webhook.module';
import { TaskModule } from './task/task.module';
import { AiModule } from './ai/ai.module';

import { BookmarksModule } from './bookmarks/bookmarks.module';
import { ApiTokensModule } from './api-tokens/api-tokens.module';
import { NotificationsModule } from './notifications/notifications.module';
import { BillingModule } from './billing/billing.module';
import { WorkspaceModule } from './workspace/workspace.module';
import { StatsModule } from './stats/stats.module';
import { ScraperModule } from './scraper/scraper.module';
import { AuthModule } from './auth/auth.module';
import { SettingsModule } from './settings/settings.module';
import { CrawlModule } from './crawl/crawl.module';
import { SnapshotModule } from './snapshot/snapshot.module';
import { ParseModule } from './parse/parse.module';

import { V2Module } from './v2/v2.module';

@Module({
  imports: [
    DatabaseModule,
    HealthModule,
    MetricsModule,
    AuditModule,
    ActorModule,
    DatasetsModule,
    KvStoresModule,
    RequestQueuesModule,
    RunModule,
    ScheduleModule,
    TaskModule,
    WebhookModule,
    AiModule,
    BookmarksModule,
    ApiTokensModule,
    NotificationsModule,
    BillingModule,
    WorkspaceModule,
    StatsModule,
    ScraperModule,
    AuthModule,
    SettingsModule,
    CrawlModule,
    SnapshotModule,
    ParseModule,
    V2Module,
  ],
  controllers: [],
  providers: [],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // 全局请求日志 + 指标采集（health/metrics 自身路径在中间件内跳过）
    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
