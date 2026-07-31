'use client';

/**
 * 侧栏导航组件 — 白色侧栏 + 左指示条选中态
 *
 * 支持折叠态：collapsed=true 时仅显示图标（居中 + title tooltip），
 * 分组标题退化为细分隔线，可展开分组平铺渲染子项。
 *
 * active 优先级：显式传入的 active prop > NavLink 自身 isActive
 * （用于“执行器”等需要自定义子路由匹配的菜单项）。
 */
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

import { cn } from '../lib/cn';

/* ================================================================
   样式
   ================================================================ */

/**
 * 选中态（左指示条 + 浅主色底）
 * 注：文字颜色加 `!` — antd 运行时注入无 layer 的 `a { color }` 重置，
 * 无 layer 样式恒胜 layer 内样式，必须 important 才能覆盖。
 */
const activeCls = cn(
  'bg-primary/10! font-semibold text-primary!',
  'before:opacity-100',
);

/** 菜单项基础类（展开态） */
const linkBase = cn(
  'relative flex h-9 items-center gap-2.5 rounded-lg px-3',
  'text-sm font-medium text-neutral-600! no-underline! transition-colors duration-100',
  '[&_svg]:size-4.5 [&_svg]:shrink-0 hover:bg-neutral-100! hover:text-neutral-900!',
  // 左指示条：选中时显示（位于菜单项左缘，侧栏 overflow-hidden 不会裁剪）
  'before:absolute before:left-0 before:h-4 before:w-[3px] before:rounded-full before:bg-primary before:opacity-0 before:content-[""]',
);

/** 折叠态：仅图标居中 */
const linkCollapsed = cn(
  'justify-center px-0',
  'before:hidden',
);

/** 子项缩进（展开态） */
const linkSub = 'pl-9';

/** 图标槽位 */
const iconSlot = 'flex w-4.5 shrink-0 items-center justify-center text-center';

/** 右侧计数徽标 */
const badgeCls = cn(
  'ml-auto shrink-0 rounded-full bg-primary/10 px-1.5 text-[10px] font-semibold leading-4 text-primary',
);

/* ================================================================
   组件
   ================================================================ */

interface SideNavItemProps {
  to: string
  icon: ReactNode
  label: string
  className?: string
  /** 折叠态：仅图标 + tooltip */
  collapsed?: boolean
  /** 精确匹配（如 /apify 不被 /apify/xxx 误激活） */
  end?: boolean
  /** 显式选中（覆盖 NavLink 自身匹配） */
  active?: boolean
  /** 右侧计数徽标（折叠态隐藏） */
  badge?: ReactNode
}

/** 一级导航 — active prop 显式传入时覆盖 NavLink 自身匹配 */
export function SideNavItem({ to, icon, label, className, collapsed, end, active, badge }: SideNavItemProps) {
  return (
    <NavLink to={to} end={end} title={collapsed ? (badge ? `${label} (${badge})` : label) : undefined}
      className={({ isActive }) => cn(linkBase, (active ?? isActive) && activeCls, collapsed && linkCollapsed, className)}>
      <span className={iconSlot}>{icon}</span>
      {!collapsed && (
        <>
          <span className="flex-1 truncate">{label}</span>
          {badge != null && <span className={badgeCls}>{badge}</span>}
        </>
      )}
    </NavLink>
  );
}

/** 子导航（缩进） */
export function SideSubItem({ to, icon, label, collapsed, active, badge }: SideNavItemProps) {
  return (
    <NavLink to={to} title={collapsed ? (badge ? `${label} (${badge})` : label) : undefined}
      className={({ isActive }) => cn(linkBase, (active ?? isActive) && activeCls, !collapsed && linkSub, collapsed && linkCollapsed)}>
      <span className={iconSlot}>{icon}</span>
      {!collapsed && (
        <>
          <span className="flex-1 truncate">{label}</span>
          {badge != null && <span className={badgeCls}>{badge}</span>}
        </>
      )}
    </NavLink>
  );
}

/** 可收起分组标题 */
export function SideExpandItem({
  icon, label, open, onToggle, children, collapsed,
}: {
  icon: ReactNode; label: string; open: boolean; onToggle: () => void; children: ReactNode
  collapsed?: boolean
}) {
  // 折叠态：平铺渲染子项（无分组标题）
  if (collapsed) return <>{children}</>;

  return (
    <>
      <div
        onClick={onToggle}
        title={label}
        className="relative flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-neutral-600 transition-colors duration-100 [&_svg]:size-4.5 [&_svg]:shrink-0 hover:bg-neutral-100 hover:text-neutral-900"
      >
        <span className={iconSlot}>{icon}</span>
        <span className="flex-1 truncate">{label}</span>
        <span
          className="shrink-0 text-neutral-400 transition-transform duration-150"
          style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 20 20">
            <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="m5 7.5 5 5 5-5"/>
          </svg>
        </span>
      </div>
      {open && <div className="mt-0.5 flex flex-col gap-0.5">{children}</div>}
    </>
  );
}

/** 导航分组 — 展开显示标题，折叠显示细分隔线 */
export function NavSection({
  title, collapsed, children,
}: {
  title?: string; collapsed?: boolean; children?: ReactNode
}) {
  if (collapsed) {
    return (
      <div className="my-1 flex flex-col gap-1">
        <div className="mx-3 h-px bg-neutral-200" />
        {children}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-0.5">
      {title && (
        <div className="px-3 pb-1.5 pt-5 text-xs font-medium uppercase tracking-wider text-neutral-400 first:pt-3">
          {title}
        </div>
      )}
      {children}
    </div>
  );
}
