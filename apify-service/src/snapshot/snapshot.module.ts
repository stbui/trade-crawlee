/**
 * 快照存储模块（模块 A 产出 / 模块 B 消费）
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SnapshotService } from './snapshot.service';

@Module({
  imports: [DatabaseModule],
  providers: [SnapshotService],
  exports: [SnapshotService],
})
export class SnapshotModule {}
