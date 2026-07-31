/**
 * 调度模块
 *
 * 职责：定时调度 CRUD
 */
import { Module } from '@nestjs/common';
import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';
import { RunModule } from '../run/run.module';

@Module({
  imports: [RunModule],
  controllers: [ScheduleController],
  providers: [ScheduleService],
  exports: [ScheduleService],
})
export class ScheduleModule {}
