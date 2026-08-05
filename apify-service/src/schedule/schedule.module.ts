/**
 * 调度模块
 *
 * 职责：定时调度 CRUD
 */
import { Module } from '@nestjs/common';

import { ScheduleService } from './schedule.service';
import { RunModule } from '../run/run.module';
import { DatasetsModule } from '../datasets/datasets.module';

@Module({
  imports: [RunModule, DatasetsModule],
  controllers: [],
  providers: [ScheduleService],
  exports: [ScheduleService],
})
export class ScheduleModule {}
