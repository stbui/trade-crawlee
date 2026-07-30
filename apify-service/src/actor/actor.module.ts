/**
 * Actor 模块
 *
 * 职责：Actor CRUD / 构建 / 版本 / Issues / Reviews / 工作区
 */
import { Module } from '@nestjs/common';
import { ActorsController } from './actor.controller';
import { ActorService } from './actor.service';
import { IssueService } from './issue.service';
import { ReviewService } from './review.service';
import { RunModule } from '../run/run.module';
import { KvStoresModule } from '../kv-stores/kv-stores.module';
import { WorkspaceModule } from '../workspace/workspace.module';

@Module({
  imports: [RunModule, KvStoresModule, WorkspaceModule],
  controllers: [ActorsController],
  providers: [ActorService, IssueService, ReviewService],
  exports: [ActorService, IssueService, ReviewService],
})
export class ActorModule {}