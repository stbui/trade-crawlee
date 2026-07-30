/**
 * RowActions — 统一行操作下拉菜单
 *
 * 所有列表页的操作列统一使用此组件，
 * 确保视觉和交互一致。
 */

import { EllipsisOutlined } from '@ant-design/icons';
import { Dropdown } from 'antd';
import type { MenuProps } from 'antd';

export interface RowActionItem {
  key: string
  label: string
  icon?: React.ReactNode
  danger?: boolean
  disabled?: boolean
  onClick?: () => void
}

interface RowActionsProps {
  items: RowActionItem[]
}

export function RowActions({ items }: RowActionsProps) {
  const menuItems: MenuProps['items'] = items.map(item => ({
    key: item.key,
    label: item.label,
    icon: item.icon,
    danger: item.danger,
    disabled: item.disabled,
    onClick: item.onClick,
  }));

  return (
    <Dropdown menu={{ items: menuItems }} trigger={['click']}>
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
