import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import * as jwt from 'jsonwebtoken';

// JWT 密钥（与主后端共享，必须在环境变量中配置）
if (!process.env.JWT_SECRET) {
  throw new Error(
    'JWT_SECRET 环境变量未配置，服务无法启动。请设置 JWT_SECRET 后重新启动。',
  );
}
const JWT_SECRET = process.env.JWT_SECRET;

export interface AuthUser {
  userId: string;
  username: string;
  role: string;
}

/**
 * JWT 认证守卫
 *
 * 从 cookie 或 Authorization header 提取并验证 JWT token
 * 兼容当前前端将 token 存储在 cookie 中的方案
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const user = this.extractUser(request);
    if (!user) {
      throw new UnauthorizedException('请先登录');
    }
    (request as any).user = user;
    return true;
  }

  extractUser(request: Request): AuthUser | null {
    // 1. 从 cookie 提取（当前前端主要方案）
    const tokenFromCookie = request.cookies?.token;
    if (tokenFromCookie) {
      return this.verifyToken(tokenFromCookie);
    }

    // 2. 从 Authorization header 提取
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const tokenFromHeader = authHeader.slice(7);
      return this.verifyToken(tokenFromHeader);
    }

    return null;
  }

  private verifyToken(token: string): AuthUser | null {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
      return decoded;
    } catch {
      return null;
    }
  }
}
