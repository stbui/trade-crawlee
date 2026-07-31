'use client';

import { ConfigProvider, App, theme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { lazy } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { AuthProvider } from '@/auth/client';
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
    // 根路径重定向到 /apify
    path: '/',
    loader: () => {
      window.location.replace('/apify');
      return null;
    },
  },
]);

const COMPONENT_TOKENS = {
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
} as const;

function ThemeConfig({ children }: { children: React.ReactNode }) {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: '#3F97F0',
          borderRadius: 0,
          padding: 12,
        },
        components: COMPONENT_TOKENS,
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
    <AuthProvider>
      <ThemeConfig>
        <RouterProvider router={router} />
      </ThemeConfig>
    </AuthProvider>
  );
}
