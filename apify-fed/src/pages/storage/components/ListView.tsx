import { Typography, Switch, Input, Table, Flex, Space } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ReactNode } from 'react';

import { BulkActionBar } from '@/components';
import type { BulkAction } from '@/components';


const { Text } = Typography;

/* ================================================================
   列配置类型
   ================================================================ */

export interface Column {
  key: string
  label: string
  width?: number | string
  align?: 'left' | 'right'
  bold?: boolean
}

/* ================================================================
   ListView Props
   ================================================================ */

export interface ListViewProps {
  loading: boolean
  loader?: ReactNode

  description?: ReactNode
  warning?: ReactNode

  items: unknown[]
  total: number
  getId: (item: unknown) => string
  getName: (item: unknown) => string
  countLabel: string
  emptyText: string
  columns: Column[]

  showUnnamed: boolean
  onShowUnnamedChange: (v: boolean) => void
  search: string
  onSearchChange: (v: string) => void

  page: number
  pageSize: number
  totalPages: number
  onPageChange: (p: number) => void
  onPageSizeChange: (s: number) => void

  selected: Set<string>
  onToggleSelect: (id: string) => void
  onToggleAll: () => void
  onClearSelection: () => void

  bulkActions: BulkAction[]

  renderId: (item: unknown) => ReactNode
  renderName: (item: unknown) => ReactNode
  renderCell: (item: unknown, column: Column) => ReactNode
  renderActions?: (item: unknown) => ReactNode
}

/* ================================================================
   ListView 组件
   ================================================================ */

export function ListView({
  loading,
  loader,
  description,
  warning,
  items,
  total,
  getId,
  countLabel,
  emptyText,
  columns,
  renderId,
  renderName,
  showUnnamed,
  onShowUnnamedChange,
  search,
  onSearchChange,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  selected,
  onToggleSelect,
  onToggleAll,
  onClearSelection,
  bulkActions,
  renderCell,
  renderActions,
}: ListViewProps) {
  if (loading) return loader ?? null;

  /* ---- Table 列定义 ---- */
  const tableColumns: ColumnsType<unknown> = [
    {
      key: 'id',
      title: 'ID',
      width: 180,
      render: (_, record) => renderId(record),
    },
    {
      key: 'name',
      title: '名称',
      render: (_, record) => renderName(record),
    },
    ...columns.map(col => ({
      key: col.key,
      title: col.label,
      width: col.width,
      align: col.align as 'left' | 'right' | undefined,
      render: (_: unknown, record: unknown) => renderCell(record, col),
    })),
  ];

  if (renderActions) {
    (tableColumns as Array<Record<string, unknown>>).push({
      key: '_actions',
      width: 40,
      render: (_: unknown, record: unknown) => (
        <div onClick={e => e.stopPropagation()} role="none">
          {renderActions(record)}
        </div>
      ),
    });
  }

  return (
    <div>
      {/* 描述区 */}
      {description && <Text style={{ display: 'block', marginBottom: 4 }}>{description}</Text>}
      {warning && <Text type="secondary" style={{ display: 'block', marginBottom: '1.2rem' }}>{warning}</Text>}

      {/* 计数 + 显示未命名开关 */}
      <Flex justify="space-between" align="center" style={{ marginBottom: '1.2rem' }}>
        <Text strong>{total} {countLabel}</Text>
        <Space size="small">
          <Switch size="small" checked={showUnnamed} onChange={onShowUnnamedChange} />
          <Text type="secondary">显示未命名的存储</Text>
        </Space>
      </Flex>

      {/* 搜索框 + 批量操作 */}
      <Flex gap="small" style={{ marginBottom: '0.8rem' }}>
        <Input.Search
          placeholder="搜索名称或 ID..."
          value={search}
          onChange={e => onSearchChange(e.target.value)}
          style={{ width: 300 }}
          allowClear
        />
        <BulkActionBar
          selectedCount={selected.size}
          onClear={onClearSelection}
          actions={bulkActions}
        />
      </Flex>

      {/* 表格 */}
      <Table
        dataSource={items}
        rowKey={record => getId(record)}
        rowSelection={{
          selectedRowKeys: Array.from(selected),
          onSelect: (record) => onToggleSelect(getId(record)),
          onSelectAll: () => onToggleAll(),
        }}
        columns={tableColumns}
        pagination={{
          current: page,
          pageSize,
          total,
          showQuickJumper: true,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          onChange: (p, ps) => {
            onPageChange(p);
            if (ps !== pageSize) onPageSizeChange(ps);
          },
        }}
        size="small"
        scroll={{ x: 'max-content' }}
        locale={{ emptyText }}
        onRow={() => ({
          style: { cursor: 'default' },
        })}
      />
    </div>
  );
}

/* ================================================================
   工具函数
   ================================================================ */

export function fmtDate(t: string): string {
  if (!t) return '—';
  return `${t.slice(0, 10)  } ${  t.length > 10 ? t.slice(11, 19) : ''}`;
}

export function fmtBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
