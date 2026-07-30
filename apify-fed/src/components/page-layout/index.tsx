'use client';

import type { ReactNode } from 'react';

/**
 * 通用页面布局容器 — 为页面提供标准内容包裹层
 * 用于 Apify Actor 源代码编辑页等需要全宽布局的场景
 */
export default function PageLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
