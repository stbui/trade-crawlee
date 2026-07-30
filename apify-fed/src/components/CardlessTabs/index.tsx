/**
 * 共享 CardlessTab 组件 — TabsWrapper + Tablist + TabItem
 *
 * 使用示例:
 *   const tabs = [{ path: '', label: '概览', icon: <Icon /> }, ...]
 *   <CardlessTabs tabs={tabs} currentPath={currentTab} baseUrl="/apify/xxx" navigate={navigate} />
 */
import type { ReactNode } from 'react';
import styled from 'styled-components';

import { THEME } from '../theme';

/* ── Tab 容器 ── */

export const TabsWrapper = styled.div`
  height: 4.571rem; display: flex;
  padding: 0.914rem 1.6rem; box-sizing: content-box;
  border-top: 1px solid ${THEME.sep}; border-bottom: 1px solid ${THEME.sep};
  background: ${THEME.bgMuted};
`;

export const Tablist = styled.div`
  min-width: 0; display: flex; flex-grow: 1; overflow-x: auto;
  align-items: center; gap: 0.4rem;
  -ms-overflow-style: none; scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
`;

export const TabItem = styled.button<{ $active: boolean }>`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  flex-shrink: 0; cursor: pointer; position: relative;
  transition: background-color 0.12s ease-out, border-color 0.12s ease-out, color 0.12s ease-out;
  z-index: 1; height: 3.657rem; padding: 0 0.914rem; border-radius: 6px;
  background-color: ${p => p.$active ? THEME.bg : 'transparent'};
  border: 1px solid ${p => p.$active ? THEME.border : 'transparent'};
  color: ${p => p.$active ? THEME.text : THEME.textMuted};
  font-size: 1.371rem; font-weight: 600; font-family: Inter, sans-serif;
  &:hover { background-color: ${p => p.$active ? THEME.bg : THEME.chipBg}; color: ${THEME.text}; }
  &:disabled { color: #ccc; pointer-events: none; }
  .tab-icon { color: inherit; flex-shrink: 0; display: flex; }
  .tab-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

export const TabBadge = styled.span`
  font-size: 1.1rem; font-weight: 500; color: ${THEME.textMuted}; margin-left: 0.2rem;
`;

/* ── 类型 ── */

export interface TabDef {
  path: string
  label: string
  icon: ReactNode
  badge?: number
  disabled?: boolean
}

export interface CardlessTabsProps {
  tabs: TabDef[]
  currentPath: string
  baseUrl: string
  onNavigate: (path: string) => void
  /** 外部传入的额外 badge 数据 (key=tab.path, value=badgeNumber) */
  dynamicBadges?: Record<string, number | undefined>
}

/* ── 使用 hook 的版本 ── */

export function CardlessTabs({ tabs, currentPath, baseUrl, onNavigate, dynamicBadges }: CardlessTabsProps) {
  return (
    <nav>
      <TabsWrapper>
        <Tablist role="tablist">
          {tabs.map(tab => {
            const badge = dynamicBadges?.[tab.path] ?? tab.badge;
            return (
              <TabItem
                key={tab.path}
                $active={currentPath === tab.path}
                disabled={tab.disabled}
                onClick={() => onNavigate(`${baseUrl}/${tab.path}`.replace(/\/$/, ''))}
                role="tab"
              >
                <span className="tab-icon">{tab.icon}</span>
                <span className="tab-title">
                  {tab.label}
                  {badge !== undefined && <TabBadge>{badge}</TabBadge>}
                </span>
              </TabItem>
            );
          })}
        </Tablist>
      </TabsWrapper>
    </nav>
  );
}

/* ── 返回按钮 ── */

export const BackBtn = styled.button`
  background: none; border: none; cursor: pointer;
  color: ${THEME.textMuted}; padding: 0.4rem; display: flex; align-items: center;
  transition: color 0.12s;
  &:hover { color: ${THEME.text}; }
`;
