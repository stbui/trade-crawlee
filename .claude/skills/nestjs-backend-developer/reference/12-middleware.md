# 12 中间件开发规范

## 1. 中间件适用场景

请求日志、CORS、IP 拦截、请求预处理、静态文件托管

## 2. 区分概念：Middleware vs Guard vs Interceptor

| 组件 | 执行时机 | 适合场景 |
|------|---------|---------|
| Middleware | 路由匹配前（最早） | 请求日志、IP 过滤、静态文件、CORS |
| Guard | 路由执行前（可访问 reflector） | 认证授权、角色校验 |
| Interceptor | 路由执行前后（可修改响应流） | 响应包装、日志时间、缓存 |
| Pipe | 参数解析时 | 参数校验、类型转换 |

## 3. 注册方式

```typescript
// 全局中间件（main.ts）
app.use(new LoggerMiddleware());

// 模块中间件
@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(LoggerMiddleware)
      .forRoutes('users');  // 仅对 /users 路径生效
  }
}
```

## 4. 推荐写法：函数式中间件

```typescript
// common/middleware/logger.middleware.ts
import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction): void {
    const { method, originalUrl } = req;
    const start = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - start;
      this.logger.log(`${method} ${originalUrl} ${res.statusCode} ${duration}ms`);
    });

    next();
  }
}
```

简化的函数式中间件：

```typescript
import { Request, Response, NextFunction } from 'express';

export function corsMiddleware(req: Request, res: Response, next: NextFunction) {
  res.header('Access-Control-Allow-Origin', '*');
  next();
}
```

注册方式：

```typescript
consumer.apply(corsMiddleware).forRoutes('*');
```

## 5. 执行顺序

```
全局 Middleware → 模块 Middleware → Guard → Pipe → Controller → Interceptor
```

Middleware 中发生的异常可以通过异常过滤器捕获，前提是中间件中使用了 `throw`（而非直接 `res.end`）。

## 6. 禁止行为

- 使用中间件实现权限校验（应交给 Guard）
- 在中间件写复杂业务逻辑
- 中间件阻塞 next 调用导致请求挂起