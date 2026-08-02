/**
 * 应用全局配置
 *
 * 集中管理 CORS、管道、拦截器、过滤器等全局设置。
 */
import { INestApplication, ValidationPipe, RequestMethod } from '@nestjs/common';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';

/** 配置全局中间件、管道、拦截器、过滤器 */
export function setupApp(app: INestApplication): void {
  // 全局路由前缀：/api/* 业务路由保留；/v2/* 为 Apify 官方 API 兼容层，不走前缀
  app.setGlobalPrefix('api', {
    exclude: [{ path: 'v2/(.*)', method: RequestMethod.ALL }],
  });

  // JSON body parser（限制 5MB，Actor 批量入库大负载需要）
  app.use(json({ limit: '5mb', strict: false }));
  app.use(urlencoded({ extended: true, limit: '5mb' }));

  // 全局参数校验（自动验证 DTO）
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  // 全局 CORS — 开发环境允许局域网 IP 访问
  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
      const allowedOrigins = [
        process.env.FRONTEND_URL,
        'http://localhost:5173',
        'http://localhost:5174',
      ].filter((s): s is string => !!s);
      // 无 origin（服务端请求）或匹配允许列表（含局域网 IP），则放行
      if (!origin || allowedOrigins.some((o) => origin.startsWith(o.replace(/\/$/, ''))) || /^https?:\/\/192\.168\./.test(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  });

  // 解析 cookie（兼容当前前端 token 存在 cookie 中的方案）
  app.use(cookieParser());

  // 全局拦截器：统一响应格式 { error_code: 0, data: ... }
  app.useGlobalInterceptors(new ResponseInterceptor());

  // 全局异常过滤器：统一错误格式 { error_code: -1, msg: ... }
  app.useGlobalFilters(new AllExceptionsFilter());
}
