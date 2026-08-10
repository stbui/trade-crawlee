/**
 * KvStoresTab — KV Store Tab
 *
 * KV Store 列表：搜索、分页、行选择批量删除。
 */
import { useList } from '@refinedev/core';
import { Button, Empty, Flex, Input, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, TableSkeleton } from '@/components';
import type { BulkAction } from '@/components';
import { useDeleteConfirm } from '@/hooks/use-delete-confirm';
import { api } from '@/utils/resource';

import { PAGINATION, StoreDescription, fmtBytes, useStoreFilter } from './shared';
import { fmtDateTime } from '@/utils/format';

const { Text } = Typography;

/* ================================================================
   类型
   ================================================================ */

interface KvStoreItem {
  id: string
  name: string
  storageBytes?: number
  createdAt?: string
  modifiedAt?: string
}

/** 搜索匹配文本（模块级稳定函数） */
const toText = (d: KvStoreItem) => `${d.id} ${d.name || ''}`;

export default function KvStoresTab() {
  const navigate = useNavigate();
  const { confirmDelete, confirmBatchDelete } = useDeleteConfirm();
  const { query: { isLoading: loading, refetch: refresh = () => {} } = {}, result: { data = [] } = {} } = useList({ resource: 'kv-stores', pagination: { mode: 'off' } });
  const list = data as KvStoreItem[];
  const { search, setSearch, filtered } = useStoreFilter(list, toText);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /* ── 删除单个 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    confirmDelete({
      subject: 'KV Store',
      name: name || id,
      apiUrl: api.kvStore(id),
      onDone: refresh,
    });
  }, [confirmDelete, refresh]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(() => {
    if (!selectedRowKeys.length) return;
    confirmBatchDelete({
      subject: 'KV Store',
      apiUrl: api.kvStore,
      ids: selectedRowKeys as string[],
      onDone: () => { setSelectedRowKeys([]); refresh(); },
    });
  }, [selectedRowKeys, confirmBatchDelete, refresh]);

  /* ── 列定义 ── */

  const columns: ColumnsType<KvStoreItem> = useMemo(() => [
    {
      key: 'id',
      title: 'ID',
      width: 320,
      render: (_, record) => (
        <Button type="link" size="small" className="p-0 font-mono"
          onClick={e => { e.stopPropagation(); navigate(`/apify/storage/kv-stores/${record.id}`); }}
        >
          {record.id}
        </Button>
      ),
    },
    {
      key: 'name',
      title: '名称',
      render: (_, record) => record.name || <Text type="secondary">未命名</Text>,
    },
    {
      key: 'storageBytes',
      title: '大小',
      align: 'right',
      render: (_, record) => fmtBytes(record.storageBytes),
    },
    {
      key: 'createdAt',
      title: '创建时间',
      render: (_, record) => record.createdAt ? fmtDateTime(record.createdAt) : '—',
    },
    {
      key: 'updatedAt',
      title: '修改时间',
      render: (_, record) => record.modifiedAt ? fmtDateTime(record.modifiedAt) : '—',
    },
    {
      key: '_actions',
      width: 140,
      title: '操作',
      render: (_, record) => (
        <Space size={0} onClick={e => e.stopPropagation()}>
          <Button type="link" size="small" onClick={() => navigate(`/apify/storage/kv-stores/${record.id}`)}>查看详情</Button>
          <Button type="link" size="small" danger onClick={() => handleDelete(record.id, record.name)}>删除</Button>
        </Space>
      ),
    },
  ], [navigate, handleDelete]);

  /* ── 批量操作定义 ── */

  const bulkActions: BulkAction[] = useMemo(() => [
    { label: '删除', onClick: handleBatchDelete, danger: true },
  ], [handleBatchDelete]);

  /* ── 加载中 ── */

  if (loading) {
    return <TableSkeleton rows={5} />;
  }

  /* ── 渲染 ── */

  return (
    <div>
      <StoreDescription
        retention={<>未命名的键值存储将在 7 天后自动删除。{' '}<a className="link-primary" href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a></>}
      >
        键值存储将记录或文件保存在唯一键下，用于存储输入/输出、持久化爬取状态、保存截图等。{' '}
        <a className="link-primary" href="https://docs.apify.com/platform/storage/key-value-store" target="_blank" rel="noreferrer">了解更多</a>
      </StoreDescription>

      {/* 搜索 + 批量操作 + 计数 */}
      <Flex>
          <Input.Search
            placeholder="搜索名称或 ID..."
            value={search}
            onChange={e => { setSearch(e.target.value); setSelectedRowKeys([]); }}
            className="w-[300px]!"
            allowClear
            onClear={() => { setSearch(''); setSelectedRowKeys([]); }}
          />
          <BulkActionBar
            selectedCount={selectedRowKeys.length}
            onClear={() => setSelectedRowKeys([])}
            actions={bulkActions}
          />
      </Flex>

      {/* 表格 */}
      <Table<KvStoreItem>
        dataSource={filtered}
        rowKey="id"
        rowSelection={{
          selectedRowKeys,
          onChange: keys => setSelectedRowKeys(keys),
        }}
        columns={columns}
        pagination={PAGINATION}
        size="small"
        scroll={{ x: 'max-content' }}
        onRow={(record) => ({
          className: 'cursor-pointer',
          onClick: () => navigate(`/apify/storage/kv-stores/${record.id}`),
        })}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={search ? '没有匹配的键值存储' : '暂无键值存储'}
            />
          ),
        }}
      />
    </div>
  );
}
