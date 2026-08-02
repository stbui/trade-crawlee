/**
 * Webhook 模块
 *
 * 职责：Webhook CRUD
 */
import { Module } from '@nestjs/common';

import { WebhookService } from './webhook.service';

@Module({
  controllers: [],
  providers: [WebhookService],
  exports: [WebhookService],
})
export class WebhookModule {}
