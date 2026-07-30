import { SetMetadata } from '@nestjs/common';
import { PERMISSIONS_KEY } from './permissions.guard';

/**
 * 权限装饰器
 *
 * 标记 Controller 或 Handler 所需的权限
 *
 * @example
 * @Permissions('actors:read', 'actors:write')
 * @Post()
 * async create() { ... }
 */
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
