/**
 * 批量操作栏 — 行选中后出现，N selected + 操作按钮
 */
import { Button } from 'antd';
import type { ReactNode } from 'react';
import styled from 'styled-components';

import { StrokeIcon, ICONS } from '../icons';
import { THEME } from '../theme';

/* ── 样式 ── */

export const BulkBar = styled.div`
  display: flex; align-items: center; gap: 0.8rem;
 background: ${THEME.bg};
`;
export const BulkLabel = styled.div`
`;
export const BulkDivider = styled.div`width: 1px; height: 20px; background: ${THEME.sep};`;
export const BulkActions = styled.div`display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;`;

/* ── 接口 ── */

export interface BulkAction {
  label: string
  onClick: () => void
  danger?: boolean
}

export interface BulkActionBarProps {
  selectedCount: number
  onClear: () => void
  actions: BulkAction[]
}

/* ── 组件 ── */

export function BulkActionBar({ selectedCount, onClear, actions }: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <BulkBar>
      <Button type="text" onClick={onClear} title="Clear selection" size="small"
        icon={<StrokeIcon d={ICONS.cross} />} style={{ width: 28, height: 28 }} />
      <div>已选 {selectedCount} 项</div>
      <BulkActions>
        {actions.map((a, i) => (
          <Button key={i} size="small" onClick={a.onClick} danger={a.danger}>
            {a.label}
          </Button>
        ))}
      </BulkActions>
    </BulkBar>
  );
}
