import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Request } from 'express';

export interface ApiSuccessResponse<T> {
  error_code: 0;
  data: T;
}

/**
 * 全局响应拦截器
 *
 * 统一 API 成功响应格式：
 * { error_code: 0, data: <controller 返回值> }
 *
 * 与主后端响应格式完全兼容
 *
 * SSE 端点（路径含 /stream）与 /v2 官方 API 兼容层跳过包装
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiSuccessResponse<T>> {
    // SSE 端点跳过全局拦截器，避免破坏 text/event-stream 协议
    // /v2/* 为 Apify 官方 API 兼容层：响应体直接返回资源对象（无 error_code 包装）
    const request = context.switchToHttp().getRequest<Request>();
    if (
      request.path?.includes('/stream') ||
      request.path?.startsWith('/v2')
    ) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data) => {
        // 如果 controller 已返回 { error_code, data/msg } 格式，透传不二次包装
        if (data && typeof data === 'object' && 'error_code' in data) {
          return data;
        }
        return {
          error_code: 0 as const,
          data,
        };
      }),
    );
  }
}
