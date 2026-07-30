/**
 * Refine Provider 入口
 *
 * 将 Refine 各 Provider 组装为 <RefineWrapper> 组件，
 * 包裹 apify 模块全部页面，提供 Refine Context。
 *
 * 使用方式：在 layout.tsx 中包裹 <Outlet> 或整页。
 */

'use client';

import { Refine } from '@refinedev/core';
import { type ReactNode } from 'react';

import { authProvider } from './auth-provider';
import { dataProvider } from './data-provider';
import { notificationProvider } from './notification-provider';
import { resources } from './resources';
import { useRouterProvider } from './router-provider';

/**
 * RefineWrapper — Refine 上下文容器
 *
 * 注意：dataProvider 暂不传 resources 路由属性（list/show/etc），
 * 因为 apify 模块保留现有 React Router v7 路由，不依赖 Refine 自动路由。
 * 未来需要 Refine 自动路由时可补充。
 */
export function RefineProvider({ children }: { children: ReactNode }) {
  const routerProvider = useRouterProvider();

  return (
    <Refine
      routerProvider={routerProvider}
      dataProvider={dataProvider}
      authProvider={authProvider}
      notificationProvider={notificationProvider}
      resources={resources}
      options={{
        disableTelemetry: true,
        reactQuery: {
          clientConfig: {
            defaultOptions: {
              queries: {
                refetchOnWindowFocus: false,
                retry: 1,
                staleTime: 300_000,
              },
            },
          },
        },
      }}
    >
      {children}
    </Refine>
  );
}
