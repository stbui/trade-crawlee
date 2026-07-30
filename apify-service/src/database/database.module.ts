import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';

/**
 * 数据库模块（全局单例）
 *
 * 提供 Drizzle ORM 实例的依赖注入
 * 各 Service 通过 constructor 注入 DatabaseService
 */
@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
