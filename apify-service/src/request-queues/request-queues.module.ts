/**
 * 请求队列模块
 *
 * 职责：Request Queue CRUD 及条目管理
 */
import { Module } from '@nestjs/common';
import { RequestQueuesController } from './request-queues.controller';
import { RequestQueueService } from './request-queues.service';

@Module({
  controllers: [RequestQueuesController],
  providers: [RequestQueueService],
  exports: [RequestQueueService],
})
export class RequestQueuesModule {}
