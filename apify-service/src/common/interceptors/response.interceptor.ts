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
 * SSE 端点（路径含 /stream）会跳过包装，避免破坏 SSE 协议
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
    const request = context.switchToHttp().getRequest<Request>();
    if (request.path?.includes('/stream')) return next.handle();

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
