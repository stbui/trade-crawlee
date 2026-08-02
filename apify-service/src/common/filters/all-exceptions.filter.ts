import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApifyV2Error } from '../../v2/apify-v2.error';

interface ApiErrorResponse {
  error_code: number;
  msg: string;
}

/** 生产环境是否隐藏非 HttpException 的错误详情 */
const HIDE_INTERNAL_ERRORS = process.env.NODE_ENV === 'production';

/** HTTP 状态码 → Apify 官方错误 type */
function mapStatusToType(status: number): string {
  if (status === HttpStatus.NOT_FOUND) return 'NotFound';
  if (status === HttpStatus.BAD_REQUEST || status === HttpStatus.UNPROCESSABLE_ENTITY) return 'InvalidInput';
  if (status === HttpStatus.UNAUTHORIZED) return 'Unauthorized';
  if (status === HttpStatus.CONFLICT) return 'Conflict';
  if (status === HttpStatus.TOO_MANY_REQUESTS) return 'RateLimitError';
  return 'InternalError';
}

/**
 * 全局异常过滤器
 *
 * - /v2/* 路径（Apify 官方 API 兼容层）：{ error: { message, type, data } }
 * - 其余业务路由：{ error_code: -1, msg: "错误描述" }
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = '服务器内部错误';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      message =
        typeof res === 'string'
          ? res
          : Array.isArray((res as Record<string, unknown>)?.message)
            ? ((res as Record<string, unknown>)?.message as string[]).join('; ')
            : (((res as Record<string, unknown>)?.message as string) ||
              exception.message);
    } else if (exception instanceof Error) {
      // 非预期异常：生产环境隐藏详情，开发环境透传
      message = HIDE_INTERNAL_ERRORS ? '服务器内部错误' : exception.message;
    }

    this.logger.error(
      `${request.method} ${request.url} → ${status}: ${message}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    // /v2/* 兼容层：官方错误体格式（apify-client ApifyApiError 解析约定）
    if (request.path?.startsWith('/v2')) {
      const type = exception instanceof ApifyV2Error ? exception.type : mapStatusToType(status);
      const data = exception instanceof ApifyV2Error ? exception.data : undefined;
      response.status(status).json({ error: { message, type, data } });
      return;
    }

    const body: ApiErrorResponse = {
      error_code: -1,
      msg: message,
    };

    response.status(status).json(body);
  }
}
