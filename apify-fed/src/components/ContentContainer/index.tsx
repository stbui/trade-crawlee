'use client';

/**
 * ContentContainer — 统一页面内容区
 *
 * 全站页面内容的标准包裹层：居中限宽 1200px + 统一内边距（与 PageHeader 水平对齐）。
 * 页面结构：PageHeader（全宽） + ContentContainer（内容）。
 */
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

interface ContentContainerProps {
  children: ReactNode
  className?: string
}

export function ContentContainer({ children, className }: ContentContainerProps) {
  return (
    <div className={cn('mx-auto w-full px-4 py-2', className)}>
      {children}
    </div>
  );
}
