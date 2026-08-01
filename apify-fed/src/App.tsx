'use client';

import { ConfigProvider, App, theme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { lazy } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';

import { AuthProvider } from '@/auth/client';
import { ThemeProvider, useAppTheme } from '@/components';
import { ErrorBoundary } from '@/providers/error-boundary';
import { MessageBridge } from '@/providers/message-bridge';
import apifyRouter from '@/routes';

// 懒加载登录/注册页
const LoginPage = lazy(() => import('@/pages/auth/login'));
const RegisterPage = lazy(() => import('@/pages/auth/register'));

// 创建路由
const router = createBrowserRouter([
  {
    path: '/login',
    Component: LoginPage,
  },
  {
    path: '/register',
    Component: RegisterPage,
  },
  {
    // apify 所有路由挂载到 /apify 前缀
    ...apifyRouter,
  },
  {
    // 根路径重定向到 /apify（客户端导航，不刷新页面）
    path: '/',
    Component: () => <Navigate to="/apify" replace />,
  },
]);

/** 组件级 token：亮/暗两套，暗色值与 globals.css 的 .dark 变量体系一致 */
const getComponentTokens = (isDark: boolean) =>
  isDark
    ? {
        Table: {
          cellPaddingInlineSM: 8,
          cellPaddingBlockSM: 8,
          borderColor: 'rgba(255, 255, 255, 0.12)',
          headerBg: '#1a1a1a',
          headerColor: 'rgba(255, 255, 255, 0.85)',
          rowHoverBg: '#1f1f1f',
          rowSelectedBg: 'rgba(63, 151, 240, 0.16)',
          rowSelectedHoverBg: 'rgba(63, 151, 240, 0.24)',
        },
        Drawer: {
          colorBgElevated: '#1f1f1f',
          colorBorder: 'rgba(255, 255, 255, 0.12)',
        },
        Modal: {
          colorBgElevated: '#1f1f1f',
          colorBorder: 'rgba(255, 255, 255, 0.12)',
        },
      }
    : {
        Table: {
          cellPaddingInlineSM: 8,
          cellPaddingBlockSM: 8,
          borderColor: 'rgb(228, 229, 230)',
          headerBg: 'rgb(249, 249, 250)',
          headerColor: 'rgb(31, 33, 35)',
          rowHoverBg: 'rgb(249, 249, 250)',
          rowSelectedBg: 'rgb(219, 234, 254)',
          rowSelectedHoverBg: 'rgb(199, 219, 254)',
        },
        Drawer: {
          colorBgElevated: '#ffffff',
          colorBorder: '#e5e7eb',
        },
        Modal: {
          colorBgElevated: '#ffffff',
          colorBorder: '#e5e7eb',
        },
      };

function ThemeConfig({ children }: { children: React.ReactNode }) {
  const { isDark } = useAppTheme();
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#3F97F0',
          borderRadius: 0,
          padding: 12,
          /* 与 globals.css --font-sans 对齐，消除 antd/Tailwind 字体栈差异 */
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        },
        components: getComponentTokens(isDark),
      }}
    >
      <App>
        <MessageBridge />
        {children}
      </App>
    </ConfigProvider>
  );
}

export default function AppRoot() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <ThemeConfig>
            <RouterProvider router={router} />
          </ThemeConfig>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
