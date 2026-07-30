import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';

export const PERMISSIONS_KEY = 'permissions';

/**
 * 权限校验守卫
 *
 * 配合 @Permissions() 装饰器使用，校验用户是否拥有指定权限
 * 用于 apify 等需要精细权限控制的模块
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true; // 未设置权限要求，放行
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = (request as any).user;

    if (!user) {
      throw new ForbiddenException('无权限访问');
    }

    // admin 角色拥有全部权限
    if (user.role === 'admin') {
      return true;
    }

    // 当前简化实现：仅校验 role
    const userPermissions = this.getUserPermissions(user.role);

    const hasPermission = requiredPermissions.some((perm) =>
      userPermissions.includes(perm),
    );

    if (!hasPermission) {
      throw new ForbiddenException('权限不足');
    }

    return true;
  }

  private getUserPermissions(role: string): string[] {
    const permissionsMap: Record<string, string[]> = {
      admin: ['*'],
      developer: ['actors:read', 'actors:write', 'runs:read', 'runs:write'],
      viewer: ['actors:read', 'runs:read'],
    };
    return permissionsMap[role] || [];
  }
}
