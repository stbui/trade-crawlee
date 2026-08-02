/**
 * Apify API v2 兼容层错误
 *
 * 错误响应体格式（与官方 apify-client ApifyApiError 解析一致）：
 * { error: { message, type, data } }
 */
import { HttpException, HttpStatus } from '@nestjs/common';

export type ApifyErrorType =
  | 'NotFound'
  | 'InvalidInput'
  | 'Unauthorized'
  | 'Conflict'
  | 'RateLimitError'
  | 'InternalError'
  | 'StorageNotAvailable'
  | 'RequestQueueOperationError';

export class ApifyV2Error extends HttpException {
  readonly type: string;
  readonly data?: unknown;

  constructor(
    status: number,
    type: string,
    message: string,
    data?: unknown,
  ) {
    super({ message, type, data }, status);
    this.type = type;
    this.data = data;
  }

  /**
   * 资源不存在（404）
   *
   * type 统一为官方约定的 'record-not-found' —— apify-client 的 catchNotFoundOrThrow
   * 要求 404 且 type 为 'record-not-found' 才返回 undefined（getOrCreate 链路依赖），
   * 否则直接抛错。可读信息放在 message。
   */
  static notFound(
    _type: string = 'record-not-found',
    message = 'Resource not found',
    data?: unknown,
  ): ApifyV2Error {
    return new ApifyV2Error(HttpStatus.NOT_FOUND, 'record-not-found', message, data);
  }

  /** 输入非法 */
  static invalidInput(message: string, data?: unknown): ApifyV2Error {
    return new ApifyV2Error(HttpStatus.BAD_REQUEST, 'InvalidInput', message, data);
  }
}
