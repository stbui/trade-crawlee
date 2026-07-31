'use client';

/**
 * Page — 统一页面布局框架
 *
 * 标准页面骨架的唯一入口：标题区（PageHeader）+ 页签栏（下划线 TabsBar）
 * + 工具栏 + 内容区（ContentContainer）。页面根容器由本组件提供。
 *
 * 用法：
 *   <Page title="定时任务" description="..." actions={<Button/>}
 *         tabs={TABS} activeTab={cur} onTabChange={navigate}
 *         toolbar={<Flex>...</Flex>}>
 *     <Table ... />
 *   </Page>
 */
import type { ReactNode } from 'react';

import { ContentContainer } from '../ContentContainer';
import { PageHeader } from '../PageHeader';
import { cn } from '../lib/cn';

export interface PageTab {
  key: string
  label: ReactNode
  icon?: ReactNode
  badge?: number
}

interface PageProps {
  title: ReactNode
  description?: ReactNode
  /** 标题区右上角操作 */
  actions?: ReactNode
  /** 返回箭头目标 */
  backTo?: string
  /** 标题区底边框（bordered 头部） */
  bordered?: boolean
  /** 下划线页签（选中 2px 主色下划线） */
  tabs?: PageTab[]
  activeTab?: string
  onTabChange?: (key: string) => void
  /** 标题区下方全宽导航条（如 proxy 的 Segmented 条） */
  nav?: ReactNode
  /** 筛选/操作行（内容区顶部） */
  toolbar?: ReactNode
  /** 全高 flex 布局（表格撑满页面，如定时任务/执行器列表） */
  fullHeight?: boolean
  className?: string
  children: ReactNode
}

export function Page({
  title, description, actions, backTo, bordered,
  tabs, activeTab, onTabChange,
  nav, toolbar, fullHeight, className, children,
}: PageProps) {
  return (
    <div
      className={cn(
        'min-h-full',
        fullHeight && 'flex h-full flex-col',
        className,
      )}
    >
      <PageHeader title={title} description={description} actions={actions} backTo={backTo} bordered={bordered} />

      {nav && <div className="shrink-0">{nav}</div>}

      {tabs && tabs.length > 0 && (
        <div className="flex shrink-0 border-b border-neutral-200 px-8">
          {tabs.map(t => (
            <button
              key={t.key}
              type="button"
              onClick={() => onTabChange?.(t.key)}
              className={cn(
                'mb-[-1px] flex cursor-pointer items-center gap-2 border-0 border-b-2 bg-transparent px-5 py-3 text-xl transition-colors duration-100',
                activeTab === t.key
                  ? 'border-primary font-semibold text-neutral-900'
                  : 'border-transparent font-medium text-neutral-500 hover:text-neutral-900',
              )}
            >
              {t.icon}
              {t.label}
              {t.badge != null && t.badge > 0 && (
                <span className="rounded-full bg-primary/10 px-1.5 text-xs font-semibold leading-4 text-primary">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {toolbar && <ContentContainer className="!py-6">{toolbar}</ContentContainer>}

      <ContentContainer className={fullHeight ? 'flex min-h-0 flex-1 flex-col' : undefined}>
        {children}
      </ContentContainer>
    </div>
  );
}
