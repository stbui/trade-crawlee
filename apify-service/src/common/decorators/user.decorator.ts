/**
 * 当前用户参数装饰器
 *
 * 从请求上下文中提取 JWT 认证用户信息。
 * 配合 JwtAuthGuard 使用，自动从 request.user 中取值。
 *
 * @example
 * ```ts
 * @Get('profile')
 * async profile(@User() user: AuthUser) {
 *   return user;
 * }
 *
 * @Get('userId')
 * async userId(@User('userId') userId: string) {
 *   return userId;
 * }
 * ```
 */
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export interface AuthUser {
  userId: string;
  username: string;
  role: string;
}

export const User = createParamDecorator(
  (
    data: keyof AuthUser | undefined,
    ctx: ExecutionContext,
  ): AuthUser | string | undefined => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const user = (request as any).user as AuthUser | undefined;
    return data ? user?.[data] : user;
  },
);
