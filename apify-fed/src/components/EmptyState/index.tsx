'use client';

/**
 * EmptyState — 统一空态提示（图标 + 文案 + 操作引导）
 */
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

interface EmptyStateProps {
  children?: ReactNode
  /** 图标（emoji 或 SVG），默认无 */
  icon?: ReactNode
  /** 操作引导按钮 */
  action?: ReactNode
  className?: string
}

export function EmptyState({ children, icon, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-4 py-16 text-center text-neutral-500', className)}>
      {icon && <div className="mb-4 text-4xl opacity-60">{icon}</div>}
      <div>{children}</div>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
