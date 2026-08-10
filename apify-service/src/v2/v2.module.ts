/**
 * Apify API v2 兼容层模块
 *
 * 暴露官方 apify-client / apify SDK 所需的 /v2/* 端点，
 * 复用现有领域 service（datasets/kv-stores/request-queues/run/actor/auth）。
 *
 * 注意：KV records 的 PUT 需要解析 text/plain 与二进制 body
 * （全局 express.json 只解析 application/json），在模块级挂中间件。
 */
import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import * as express from 'express';

import { ActorModule } from '../actor/actor.module';
import { CrawlerModule } from '../crawler/crawler.module';
import { RunModule } from '../run/run.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { KvStoresModule } from '../kv-stores/kv-stores.module';
import { RequestQueuesModule } from '../request-queues/request-queues.module';
import { AuthModule } from '../auth/auth.module';

import { DatasetsV2Controller } from './datasets.v2.controller';
import { KeyValueStoresV2Controller } from './key-value-stores.v2.controller';
import { RequestQueuesV2Controller } from './request-queues.v2.controller';
import { ActorRunsV2Controller } from './actor-runs.v2.controller';
import { ActsV2Controller, ActsAliasV2Controller } from './acts.v2.controller';
import { UsersV2Controller } from './users.v2.controller';
import { ActorTasksV2Controller, SchedulesV2Controller } from './tasks-schedules.v2.controller';
import { ConsoleV2Controller } from './console.v2.controller';
import { SitesV2Controller, SnapshotsV2Controller } from './sites.v2.controller';
import { CrawlersV2Controller } from './crawlers.v2.controller';
import { GovV2Controller } from './gov.v2.controller';
import { TendersV2Controller } from './tenders.v2.controller';

import { TaskModule } from '../task/task.module';
import { ScheduleModule } from '../schedule/schedule.module';
import { WebhookModule } from '../webhook/webhook.module';
import { BookmarksModule } from '../bookmarks/bookmarks.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BillingModule } from '../billing/billing.module';
import { SettingsModule } from '../settings/settings.module';
import { ApiTokensModule } from '../api-tokens/api-tokens.module';
import { AiModule } from '../ai/ai.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { CrawlModule } from '../crawl/crawl.module';
import { SnapshotModule } from '../snapshot/snapshot.module';
import { ParseModule } from '../parse/parse.module';
import { GovTemplateModule } from '../gov-template/gov-template.module';
import { AttachmentModule } from '../attachment/attachment.module';
import { QualityModule } from '../quality/quality.module';
import { TenderModule } from '../tender/tender.module';

@Module({
  imports: [
    ActorModule,
    CrawlerModule,
    RunModule,
    DatasetsModule,
    KvStoresModule,
    RequestQueuesModule,
    AuthModule,
    TaskModule,
    ScheduleModule,
    WebhookModule,
    BookmarksModule,
    NotificationsModule,
    BillingModule,
    SettingsModule,
    ApiTokensModule,
    AiModule,
    WorkspaceModule,
    CrawlModule,
    SnapshotModule,
    ParseModule,
    GovTemplateModule,
    AttachmentModule,
    QualityModule,
    TenderModule,
  ],
  controllers: [
    DatasetsV2Controller,
    KeyValueStoresV2Controller,
    RequestQueuesV2Controller,
    ActorRunsV2Controller,
    ActsV2Controller,
    ActsAliasV2Controller,
    UsersV2Controller,
    ActorTasksV2Controller,
    SchedulesV2Controller,
    ConsoleV2Controller,
    SitesV2Controller,
    SnapshotsV2Controller,
    CrawlersV2Controller,
    GovV2Controller,
    TendersV2Controller,
  ],
})
export class V2Module {
  configure(consumer: MiddlewareConsumer): void {
    // KV records PUT：text/plain 与二进制 body（官方 setRecord 以 content-type 区分）
    consumer
      .apply(
        express.text({ type: ['text/plain', 'text/*'], limit: '10mb' }),
        express.raw({
          type: ['application/octet-stream', 'application/base64', 'image/*', 'application/zip', 'application/pdf'],
          limit: '10mb',
        }),
      )
      .forRoutes('v2/*');
  }
}
