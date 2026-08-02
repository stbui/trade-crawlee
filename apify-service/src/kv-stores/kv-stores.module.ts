/**
 * KV Store 模块
 *
 * 职责：KV 存储 CRUD
 */
import { Module } from '@nestjs/common';

import { KvStoreService } from './kv-stores.service';

@Module({
  controllers: [],
  providers: [KvStoreService],
  exports: [KvStoreService],
})
export class KvStoresModule {}
