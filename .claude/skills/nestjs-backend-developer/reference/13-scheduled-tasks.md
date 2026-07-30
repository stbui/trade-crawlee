# 13 定时任务开发规范

依赖：`@nestjs/schedule`

## 1. 基本约束

1. 使用 `@Cron()` / `@Interval()` / `@Timeout()` 声明式装饰器
2. 任务统一放在独立 Service 文件中，不混杂在普通业务 Service
3. 方法必须 try-catch，异常记录日志，任务崩溃不能影响调度器和其他任务

```typescript
@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  @Cron('0 */5 * * * *')  // 每隔 5 分钟
  async syncData() {
    try {
      this.logger.log('【SyncData】开始同步数据');
      await this.dataService.sync();
      this.logger.log('【SyncData】同步完成');
    } catch (err) {
      this.logger.error(`【SyncData】同步失败: ${(err as Error).message}`, (err as Error).stack);
    }
  }
}
```

## 2. Cron 表达式格式

```
* * * * * *
│ │ │ │ │ │
│ │ │ │ │ └── 星期 (0-7, 0/7=周日)
│ │ │ │ └──── 月份 (1-12)
│ │ │ └────── 日 (1-31)
│ │ └──────── 时 (0-23)
│ └────────── 分 (0-59)
└──────────── 秒 (0-59)
```

## 3. 并发控制

多实例部署必须增加**分布式锁**防止重复执行：

```typescript
@Cron('0 0 9 * * *')  // 每天早上 9 点
async dailyReport() {
  const lockKey = 'lock:daily-report';
  const locked = await this.redis.setnx(lockKey, '1', 300); // 5分钟过期
  if (!locked) {
    this.logger.warn('【DailyReport】另一实例已在执行，跳过');
    return;
  }
  try {
    await this.reportService.generate();
  } finally {
    await this.redis.del(lockKey);
  }
}
```

## 4. 性能注意事项

- 任务执行时间不能超过调度间隔（长耗时任务应剥离到消息队列）
- 操作大量数据时必须**分批处理**，避免长时间占用数据库连接
- 耗时任务异步触发后立即返回，通过回调/通知跟踪完成状态

```typescript
// ✅ 正确：分批处理
async batchProcess(ids: number[], batchSize = 100) {
  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);
    await this.processBatch(batch);
    this.logger.log(`已处理 ${Math.min(i + batchSize, ids.length)}/${ids.length}`);
  }
}
```

## 5. 日志规范

- 任务启动、结束、异常均打印日志，携带任务名称标识
- 日志格式：`【任务名】操作描述`
- 关键执行数据（处理条数、耗时）纳入日志

## 6. 禁止行为

- 在 Controller 中写定时任务逻辑
- 定时任务执行 HTTP 长连接/长轮询
- 任务内不做任何异常处理
- 单次任务处理全量数据且不做分批