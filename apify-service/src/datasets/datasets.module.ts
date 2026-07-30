/**
 * 数据集模块
 *
 * 职责：数据集 CRUD / 条目管理 / 导出 / 过期清理
 */
import { Module } from '@nestjs/common';
import { DatasetsController } from './datasets.controller';
import { DatasetService } from './datasets.service';

@Module({
  controllers: [DatasetsController],
  providers: [DatasetService],
  exports: [DatasetService],
})
export class DatasetsModule {}
