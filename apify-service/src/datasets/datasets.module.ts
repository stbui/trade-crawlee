/**
 * 数据集模块
 *
 * 职责：数据集 CRUD / 条目管理 / 导出 / 过期清理
 */
import { Module } from '@nestjs/common';

import { DatasetService } from './datasets.service';

@Module({
  controllers: [],
  providers: [DatasetService],
  exports: [DatasetService],
})
export class DatasetsModule {}
