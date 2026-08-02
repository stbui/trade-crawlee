/**
 * 请求队列模块
 *
 * 职责：Request Queue CRUD 及条目管理
 */
import { Module } from '@nestjs/common';

import { RequestQueueService } from './request-queues.service';

@Module({
  controllers: [],
  providers: [RequestQueueService],
  exports: [RequestQueueService],
})
export class RequestQueuesModule {}
