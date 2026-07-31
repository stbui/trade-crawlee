/**
 * 批量操作栏 — 行选中后出现，N selected + 操作按钮
 */
import { Button } from 'antd';

import { StrokeIcon, ICONS } from '../icons';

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
    <div className="flex items-center gap-3 bg-surface">
      <Button type="text" onClick={onClear} title="Clear selection" size="small"
        icon={<StrokeIcon d={ICONS.cross} />} style={{ width: 28, height: 28 }} />
      <div>已选 {selectedCount} 项</div>
      <div className="flex flex-wrap items-center gap-2.5">
        {actions.map((a, i) => (
          <Button key={i} size="small" onClick={a.onClick} danger={a.danger}>
            {a.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
