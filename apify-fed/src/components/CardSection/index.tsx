'use client';

/**
 * CardSection — 白色圆角卡片容器 + 可选头部（标题/操作区）
 *
 * 替代各页自建的 `rounded-lg border bg-white` + CardHead 结构。
 */
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

interface CardSectionProps {
  title?: ReactNode
  /** 头部右侧操作区 */
  actions?: ReactNode
  /** 标题字号档位 */
  size?: 'xl' | '2xl'
  className?: string
  children: ReactNode
}

export function CardSection({ title, actions, size = '2xl', className, children }: CardSectionProps) {
  return (
    <div className={cn('overflow-hidden rounded-lg border border-neutral-200 bg-white transition-shadow duration-200 hover:shadow-[0_2px_12px_rgba(0,0,0,0.06)]', className)}>
      {(title || actions) && (
        <div
          className={cn(
            'flex items-center justify-between border-b border-neutral-200 px-6 py-5 font-medium',
            size === '2xl' ? 'text-2xl' : 'text-xl',
          )}
        >
          {title}
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
