'use client';

/**
 * 侧栏导航组件 — 简化 layout.tsx 的 12 次 NavItem 重复
 */
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import styled from 'styled-components';

/* ================================================================
   样式
   ================================================================ */

const BASE = `
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; margin: 1px 8px;
  font-size: 14px; font-weight: 500; color: #5c5c5c;
  text-decoration: none; border-radius: 8px;
  transition: all 0.1s; white-space: nowrap;
  svg { width: 16px; height: 16px; flex-shrink: 0; }
  .nav-icon { font-size: 16px; width: 20px; text-align: center; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
  .nav-label { flex: 1; }
  &:hover { color: #171717; background: #f2f2f2; }
  &.active { color: #171717; background: #e6e6e6; font-weight: 600; }
`;

export const SideNavLink = styled(NavLink)`${BASE}`;
export const SideSubLink = styled(NavLink)`
  ${BASE}
  padding: 8px 12px 8px 38px;
`;

export const SideExpandLabel = styled.div`
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; margin: 1px 8px;
  font-size: 14px; font-weight: 500; color: #5c5c5c;
  border-radius: 8px; cursor: pointer; white-space: nowrap;
  .nav-icon { width: 20px; text-align: center; flex-shrink: 0; }
  .nav-label { flex: 1; }
  .chevron { transition: transform 0.15s; color: #919191; font-size: 14px; }
  &:hover { color: #171717; background: #f2f2f2; }
`;

export const NavSection = styled.div`padding: 2px 0;`;

/* ================================================================
   辅助组件
   ================================================================ */

interface SideNavItemProps {
  to: string
  icon: ReactNode
  label: string
  className?: string
}

/** 一级导航 */
export function SideNavItem({ to, icon, label, className }: SideNavItemProps) {
  return (
    <SideNavLink to={to} className={className} end={to === '/apify'}>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
    </SideNavLink>
  );
}

/** 子导航（缩进） */
export function SideSubItem({ to, icon, label }: SideNavItemProps) {
  return (
    <SideSubLink to={to}>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
    </SideSubLink>
  );
}

/** 可收起分组标题 */
export function SideExpandItem({
  icon, label, open, onToggle, children,
}: {
  icon: ReactNode; label: string; open: boolean; onToggle: () => void; children: ReactNode
}) {
  return (
    <>
      <SideExpandLabel onClick={onToggle}>
        <span className="nav-icon">{icon}</span>
        <span className="nav-label">{label}</span>
        <span className="chevron" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 20 20">
            <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="m5 7.5 5 5 5-5"/>
          </svg>
        </span>
      </SideExpandLabel>
      {open && children}
    </>
  );
}
