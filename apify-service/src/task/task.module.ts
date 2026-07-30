/**
 * 任务模块
 *
 * 职责：任务 CRUD / 执行
 */
import { Module } from '@nestjs/common';
import { TaskController } from './task.controller';
import { TaskService } from './task.service';
import { RunModule } from '../run/run.module';

@Module({
  imports: [RunModule],
  controllers: [TaskController],
  providers: [TaskService],
  exports: [TaskService],
})
export class TaskModule {}
