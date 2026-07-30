import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

interface ApiErrorResponse {
  error_code: number;
  msg: string;
}

/** 生产环境是否隐藏非 HttpException 的错误详情 */
const HIDE_INTERNAL_ERRORS = process.env.NODE_ENV === 'production';

/**
 * 全局异常过滤器
 *
 * 统一 API 错误响应格式：
 * { error_code: -1, msg: "错误描述" }
 *
 * 与主后端响应格式完全兼容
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
          : ((res as Record<string, unknown>)?.message as string) ||
            exception.message;
    } else if (exception instanceof Error) {
      // 非预期异常：生产环境隐藏详情，开发环境透传
      message = HIDE_INTERNAL_ERRORS ? '服务器内部错误' : exception.message;
    }

    this.logger.error(
      `${request.method} ${request.url} → ${status}: ${message}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    const body: ApiErrorResponse = {
      error_code: -1,
      msg: message,
    };

    response.status(status).json(body);
  }
}
