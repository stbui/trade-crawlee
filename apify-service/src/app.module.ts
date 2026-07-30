import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';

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

import { ApifyController } from './apify.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    DatabaseModule,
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
  ],
  controllers: [ApifyController],
  providers: [AppService],
})
export class AppModule {}
