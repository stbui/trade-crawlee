'use client';

/**
 * PageHeader — 统一页面头部（标题 + 描述 + 操作区）
 *
 * 全站页面头部的唯一形态，替代各页自建 h1/Title 结构。
 */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { StrokeIcon, ICONS } from '../icons';
import { cn } from '../lib/cn';

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** 右上角操作区 */
  actions?: ReactNode
  /** 显示返回箭头，点击回退到该路径 */
  backTo?: string
  /** 底部边框变体（如 actor-dev 的条状头部） */
  bordered?: boolean
  className?: string
}

export function PageHeader({ title, description, actions, backTo, bordered, className }: PageHeaderProps) {
  const navigate = useNavigate();

  return (
    <div className={cn('px-8 py-7', bordered && 'border-b border-neutral-200', className)}>
      <div className="flex flex-col items-start gap-5">
        <div className="flex w-full items-center justify-between">
          <div className="flex min-w-0 items-center gap-3">
            {backTo && (
              <button
                type="button"
                onClick={() => navigate(backTo)}
                className="flex cursor-pointer border-0 bg-transparent p-1.5 text-neutral-500 hover:text-neutral-900"
                aria-label="返回"
              >
                <StrokeIcon d={ICONS.arrowLeft} size={20} />
              </button>
            )}
            <h1 className="m-0 truncate text-4xl leading-[44px] text-neutral-900">
              {title}
            </h1>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
        </div>
        {description && (
          <div className="text-xl font-medium leading-7 text-neutral-500">{description}</div>
        )}
      </div>
    </div>
  );
}
