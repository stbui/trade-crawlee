/**
 * RequestQueuesTab — 请求队列 Tab
 *
 * 请求队列列表：搜索、分页、行选择批量删除。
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

interface QueueItem {
  id: string
  name: string
  totalRequestCount?: number
  handledRequestCount?: number
  pendingRequestCount?: number
  stats?: { requested: number; handled: number; pending: number; failed: number; storageBytes: number }
  createdAt?: string
  modifiedAt?: string
}

/** 搜索匹配文本（模块级稳定函数） */
const toText = (d: QueueItem) => `${d.id} ${d.name || ''}`;

export default function RequestQueuesTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: { isLoading: loading, refetch: refresh = () => {} } = {}, result: { data = [] } = {} } = useList({ resource: 'request-queues', pagination: { mode: 'off' } });
  const list = data as QueueItem[];
  const { search, setSearch, filtered } = useStoreFilter(list, toText);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /* ── 删除单个 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除请求队列',
      content: `确定删除「${name || id}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await apiFetch(`/v2/request-queues/${id}`, { method: 'DELETE' });
          message.success('已删除');
          refresh();
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [message, modal, refresh]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(async () => {
    if (!selectedRowKeys.length) return;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${selectedRowKeys.length} 个请求队列吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await apiFetch(`/v2/request-queues/${id}`, { method: 'DELETE' });
            success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个请求队列`);
        setSelectedRowKeys([]);
        refresh();
      },
    });
  }, [selectedRowKeys, modal, message, refresh]);

  /* ── 列定义 ── */

  const columns: ColumnsType<QueueItem> = useMemo(() => [
    {
      key: 'id',
      title: 'ID',
      width: 320,
      render: (_, record) => (
        <Button type="link" size="small" className="p-0 font-mono"
          onClick={e => { e.stopPropagation(); navigate(`/apify/storage/queues/${record.id}`); }}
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
      key: 'total',
      title: '总请求数',
      align: 'right',
      render: (_, record) => <Text strong>{(record.stats?.requested ?? record.totalRequestCount ?? 0).toLocaleString()}</Text>,
    },
    {
      key: 'handled',
      title: '已处理请求',
      align: 'right',
      render: (_, record) => (record.stats?.handled ?? record.handledRequestCount ?? 0).toLocaleString(),
    },
    {
      key: 'pending',
      title: '待处理请求',
      align: 'right',
      render: (_, record) => (record.stats?.pending ?? record.pendingRequestCount ?? 0).toLocaleString(),
    },
    {
      key: 'failed',
      title: '失败请求',
      align: 'right',
      render: (_, record) => (record.stats?.failed ?? 0).toLocaleString(),
    },
    {
      key: 'storageBytes',
      title: '大小',
      align: 'right',
      render: (_, record) => fmtBytes(record.stats?.storageBytes ?? 0),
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
          <Button type="link" size="small" onClick={() => navigate(`/apify/storage/queues/${record.id}`)}>查看详情</Button>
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
        retention={<>未命名的请求队列将在 7 天后自动删除。队列中的每个请求会在最后一次更新后 7 天过期。{' '}<a className="link-primary" href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a></>}
      >
        请求队列是用于深度爬取的动态 URL 列表，从少量 URL 开始，递归跟进链接。{' '}
        <a className="link-primary" href="https://docs.apify.com/platform/storage/request-queue" target="_blank" rel="noreferrer">了解更多</a>
      </StoreDescription>

      {/* 搜索 + 批量操作 + 计数 */}
      <Flex justify="space-between" align="center" wrap gap="small" className="mb-3">
        <Flex gap="small" align="center">
          <Input.Search
            placeholder="搜索名称或 ID..."
            value={search}
            onChange={e => { setSearch(e.target.value); setSelectedRowKeys([]); }}
            className="w-[300px]"
            allowClear
            onClear={() => { setSearch(''); setSelectedRowKeys([]); }}
          />
          <BulkActionBar
            selectedCount={selectedRowKeys.length}
            onClear={() => setSelectedRowKeys([])}
            actions={bulkActions}
          />
        </Flex>
        <Text type="secondary" className="font-medium">{filtered.length} 个请求队列</Text>
      </Flex>

      {/* 表格 */}
      <Table<QueueItem>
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
          onClick: () => navigate(`/apify/storage/queues/${record.id}`),
        })}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={search ? '没有匹配的请求队列' : '暂无请求队列'}
            />
          ),
        }}
      />
    </div>
  );
}
