/**
 * KvStoresTab — KV Store Tab
 *
 * KV Store 列表：搜索、分页、行选择批量删除。
 */
import { useList } from '@refinedev/core';
import { App, Button, Empty, Flex, Input, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, TableSkeleton } from '@/components';
import type { BulkAction } from '@/components';
import { apiFetch } from '@/lib/api-client';

import { PAGINATION, StoreDescription, fmtBytes, useStoreFilter } from './shared';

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
  const { message, modal } = App.useApp();
  const { query: { isLoading: loading, refetch: refresh = () => {} } = {}, result: { data = [] } = {} } = useList({ resource: 'kv-stores', pagination: { mode: 'off' } });
  const list = data as KvStoreItem[];
  const { search, setSearch, filtered } = useStoreFilter(list, toText);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /* ── 删除单个 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除 KV Store',
      content: `确定删除「${name || id}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await apiFetch(`/v2/key-value-stores/${id}`, { method: 'DELETE' });
          message.success('已删除');
          refresh();
        } catch { /* apiFetch 已提示错误 */ }
      },
    });
  }, [message, modal, refresh]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(async () => {
    if (!selectedRowKeys.length) return;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${selectedRowKeys.length} 个 KV Store 吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await apiFetch(`/v2/key-value-stores/${id}`, { method: 'DELETE' });
            success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个 KV Store`);
        setSelectedRowKeys([]);
        refresh();
      },
    });
  }, [selectedRowKeys, modal, message, refresh]);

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
      render: (_, record) => record.createdAt ? dayjs(record.createdAt).format('YYYY-MM-DD HH:mm') : '—',
    },
    {
      key: 'updatedAt',
      title: '修改时间',
      render: (_, record) => record.modifiedAt ? dayjs(record.modifiedAt).format('YYYY-MM-DD HH:mm') : '—',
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
