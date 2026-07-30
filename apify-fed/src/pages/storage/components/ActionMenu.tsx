/**
 * ActionMenu — 行操作下拉菜单（基于 antd Dropdown）
 *
 * 用于数据集行的「⋯」按钮，包含查看详情、导出格式列表、删除操作。
 */
import { EllipsisOutlined } from '@ant-design/icons';
import { Dropdown } from 'antd';
import type { MenuProps } from 'antd';

import { EXPORT_FORMATS } from '../constants';

/* ================================================================
   类型
   ================================================================ */

export interface ActionMenuProps {
  /** 导航到详情页 */
  onViewDetail: () => void
  /** 导出数据集，接收格式 key */
  onExport: (format: string) => void
  /** 删除数据集 */
  onDelete: () => void
}

/* 保持向后兼容——action-menu.tsx 仍导出 FORMATS 引用 */
export { EXPORT_FORMATS as FORMATS };

/* ================================================================
   组件
   ================================================================ */

export function ActionMenu({ onViewDetail, onExport, onDelete }: ActionMenuProps) {
  const items: MenuProps['items'] = [
    { key: 'view', label: '查看详情', onClick: () => onViewDetail() },
    { type: 'divider' },
    ...EXPORT_FORMATS.map(f => ({
      key: f.key,
      label: `导出 ${f.label}`,
      onClick: () => onExport(f.key),
    })),
    { type: 'divider' },
    { key: 'delete', label: '删除', danger: true, onClick: () => onDelete() },
  ];

  return (
    <Dropdown menu={{ items }} trigger={['click']}>
      <a
        role="button"
        tabIndex={0}
        style={{ color: '#919191', cursor: 'pointer', padding: '0.2rem 0.6rem', fontSize: '1.4rem' }}
        onClick={e => e.preventDefault()}
      >
        <EllipsisOutlined />
      </a>
    </Dropdown>
  );
}
