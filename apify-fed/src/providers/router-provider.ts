/**
 * Refine Router Provider — 适配 React Router v7
 *
 * 将 React Router v7 的 navigate/location/params 映射为 Refine 的 RouterProvider 接口。
 * 用于 <Refine> 组件内部的路由感知（资源匹配、导航、返回等）。
 */

import type {
  RouterProvider,
  GoConfig,
  ParseResponse,
} from '@refinedev/core';
import { useNavigate, useLocation, Link as RouterLink } from 'react-router';

/**
 * 从路径中提取资源名
 *
 * apify 路由前缀为 /apify，资源名通常是路径中的第一个段。
 * @example '/apify/actors' → 'actors'
 * @example '/apify/actors/:actorId/runs' → 'runs'
 */
function extractResource(pathname: string): string | undefined {
  const segments = pathname.replace(/^\/apify\//, '').split('/').filter(Boolean);
  return segments[0] || undefined;
}

/**
 * 从路径中提取 action
 */
function extractAction(pathname: string, resource?: string): ParseResponse['action'] {
  if (!resource) return undefined;
  const rest = pathname.replace(/^\/apify\//, '').split('/').filter(Boolean);

  // 移除资源名后的剩余段
  const afterResource = rest.slice(1);

  // /apify/actors → list
  if (afterResource.length === 0) return 'list';

  // /apify/actors/new → create
  if (afterResource[0] === 'new') return 'create';

  // /apify/actors/:actorId → show (且不是 child 路由)
  if (afterResource.length === 1) return 'show';

  // 其他情况返回 undefined（子页面由自身管理）
  return undefined;
}

/**
 * 从路径中提取资源 ID
 */
function extractId(pathname: string): string | undefined {
  const segments = pathname.replace(/^\/apify\//, '').split('/').filter(Boolean);
  // 模式: /apify/actors/:id/xxx 或 /apify/actors/:id
  if (segments.length >= 2 && segments[0] === 'actors' && segments[1] !== 'runs' && segments[1] !== 'tasks' && segments[1] !== 'new') {
    return segments[1];
  }
  if (segments.length >= 3 && segments[0] === 'schedules' && segments[1] !== 'new') {
    return segments[1];
  }
  // storage 详情: /apify/storage/datasets/:id
  if (segments.length >= 3 && segments[0] === 'storage') {
    return segments[2];
  }
  return undefined;
}

/**
 * 自定义 Hook：创建 RouterProvider
 *
 * 必须在 React 组件内使用（因为调用了 useNavigate / useLocation 等 hooks）
 */
export function useRouterProvider(): RouterProvider {
  const navigate = useNavigate();
  const location = useLocation();

  return {
    go: () => (config: GoConfig) => {
      if (config.type === 'path') {
        return config.to || '';
      }
      navigate(config.to || '', {
        replace: config.type === 'replace',
      });
    },

    back: () => () => {
      navigate(-1);
    },

    parse: () => (): ParseResponse => {
      const pathname = location.pathname;
      const resource = extractResource(pathname);
      const id = extractId(pathname);
      const action = extractAction(pathname, resource);

      return {
        pathname: pathname + location.search,
        resource: resource
          ? { name: resource, meta: { id, action } }
          : undefined,
        id,
        action,
        params: {},
      };
    },

    Link: RouterLink as unknown as RouterProvider['Link'],
  };
}
