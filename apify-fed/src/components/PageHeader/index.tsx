/**
 * PageHeader — 统一页面头部（标题 + 描述 + 操作区）
 *
 * 全站页面头部的唯一形态，替代各页自建 h1/Title 结构。
 */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { Button } from 'antd';

import { StrokeIcon, ICONS } from '../icons';
import { cn } from '../lib/cn';

export interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** 右上角操作区 */
  actions?: ReactNode
  /** 显示返回箭头，点击回退到该路径 */
  backTo?: string
  /** 返回箭头点击回调，优先于 backTo（如「回到上一页」而非指定路由） */
  onBack?: () => void
  /** 底部边框变体（如 actor-dev 的条状头部） */
  bordered?: boolean
  className?: string
}

export function PageHeader({ title, description, actions, backTo, onBack, bordered, className }: PageHeaderProps) {
  return (
    <div className={cn('px-4 py-2', bordered && 'border-b border-line', className)}>
      <div className="flex flex-col items-start gap-5">
        <div className="flex w-full items-center justify-between">
          <div className="flex items-center gap-3">
            {(backTo || onBack) && <BackButton to={backTo} onBack={onBack} />}
            <div className="text-2xl font-semibold leading-8 text-body">
              {title}
            </div>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
        </div>
        {description && (
          <div className="text-sm font-medium leading-6 text-body-secondary">{description}</div>
        )}
      </div>
    </div>
  );
}

/** 返回按钮 — 独立子组件：仅需要返回时才挂载，无返回场景不依赖 Router 上下文 */
function BackButton({ to, onBack }: { to?: string; onBack?: () => void }) {
  const navigate = useNavigate();

  return (
    <Button
      type="text"
      size="middle"
      onClick={() => (onBack ? onBack() : to && navigate(to))}
      className="text-muted hover:bg-hover hover:text-body"
      aria-label="返回"
      icon={<StrokeIcon d={ICONS.arrowLeft} size={20} />}
    />
  );
}
