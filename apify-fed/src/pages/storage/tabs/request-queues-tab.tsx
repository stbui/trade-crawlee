/**
 * RequestQueuesTab — 请求队列 Tab
 *
 * 使用 antd Table 直接渲染请求队列列表，支持搜索、筛选、分页、批量删除等操作。
 */
import { useList, useDelete, useDeleteMany } from '@refinedev/core';
import { App, Flex, Input, Space, Spin, Table, Typography, Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar } from '@/components';
import type { BulkAction } from '@/components';

const { Text } = Typography;

/* ================================================================
   工具函数
   ================================================================ */

function fmtBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ================================================================
   类型
   ================================================================ */

interface QueueItem {
  id: string
  queueName: string
  total: number
  handled: number
  pending: number
  failed: number
  storageBytes?: number
  createdAt?: string
  updatedAt?: string
}

/* ================================================================
   组件
   ================================================================ */

export default function RequestQueuesTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: { isLoading: loading, refetch: refresh = () => {} } = {}, result: { data = [] } = {} } = useList({ resource: 'request-queues', pagination: { mode: 'off' } });
  const list = data as QueueItem[];

  /* ── Refine 删除 hooks ── */

  const { mutateAsync: deleteOne } = useDelete();
  const { mutateAsync: deleteMany } = useDeleteMany();

  /* ── 列表状态 ── */

  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /* ── 过滤 ── */

  const filtered = useMemo(
    () => list.filter(d => {
      if (search) {
        const q = search.toLowerCase();
        return d.id.toLowerCase().includes(q) || (d.queueName || '').toLowerCase().includes(q);
      }
      return true;
    }),
    [list, search],
  );

  /* ── 删除单个 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除请求队列',
      content: `确定删除「${name || id}」吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteOne({ resource: 'request-queues', id, successNotification: false });
          message.success('已删除');
          refresh();
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [message, modal, refresh, deleteOne]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(async () => {
    if (!selectedRowKeys.length) return;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${selectedRowKeys.length} 个请求队列吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteMany({ resource: 'request-queues', ids: selectedRowKeys as string[], successNotification: false });
          message.success(`已删除 ${selectedRowKeys.length} 个请求队列`);
          setSelectedRowKeys([]);
          refresh();
        } catch {
          message.error('批量删除失败');
        }
      },
    });
  }, [selectedRowKeys, modal, message, refresh, deleteMany]);

  /* ── 列定义 ── */

  const columns: ColumnsType<QueueItem> = useMemo(() => [
    {
      key: 'id',
      title: 'ID',
      width: 320,
      render: (_, record) => (
        <Button type="link" size="small"
          onClick={e => { navigate(`/apify/storage/queues/${record.id}`); }}
        >
          {record.id}
        </Button>
      ),
    },
    {
      key: 'queueName',
      title: '名称',
      render: (_, record) => record.queueName || <Text type="secondary">未命名</Text>,
    },
    {
      key: 'total',
      title: '总请求数',
      align: 'right',
      render: (_, record) => <Text strong>{(record.total || 0).toLocaleString()}</Text>,
    },
    {
      key: 'handled',
      title: '已处理请求',
      align: 'right',
      render: (_, record) => (record.handled || 0).toLocaleString(),
    },
    {
      key: 'storageBytes',
      title: '大小',
      align: 'right',
      render: (_, record) => fmtBytes(record.storageBytes || 0),
    },
    {
      key: 'createdAt',
      title: '创建时间',
      render: (_, record) => record.createdAt ? dayjs(record.createdAt).format('YYYY-MM-DD HH:mm:ss') : '—',
    },
    {
      key: 'updatedAt',
      title: '修改时间',
      render: (_, record) => record.updatedAt ? dayjs(record.updatedAt).format('YYYY-MM-DD HH:mm:ss') : '—',
    },
    {
      key: '_actions',
      width: 140, title: '操作',
      render: (_, record) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => navigate(`/apify/storage/queues/${record.id}`)}>查看详情</Button>
          <Button type="link" size="small" danger onClick={() => handleDelete(record.id, record.queueName)}>删除</Button>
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
    return (
      <Flex justify="center" align="center" style={{ minHeight: 300 }}>
        <Spin size="large" />
      </Flex>
    );
  }

  /* ── 渲染 ── */

  return (
    <div>
      {/* 描述区 */}
      <Text style={{ display: 'block', marginBottom: 4 }}>
        请求队列是用于深度爬取的动态 URL 列表，从少量 URL 开始，递归跟进链接。{' '}
        <a href="https://docs.apify.com/platform/storage/request-queue" target="_blank" style={{ color: '#246dff' }} rel="noreferrer">了解更多</a>
      </Text>
      <Text type="secondary" style={{ display: 'block', marginBottom: '1.2rem' }}>
        未命名的请求队列将在 7 天后自动删除。队列中的每个请求会在最后一次更新后 7 天过期。{' '}
        <a href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a>
      </Text>

      <Text strong style={{ display: 'block', marginBottom: '1.2rem' }}>{filtered.length} 请求队列</Text>

      {/* 搜索 + 批量操作 */}
      <Flex gap="small" style={{ marginBottom: '0.8rem' }}>
        <Input.Search
          placeholder="搜索名称或 ID..."
          value={search}
          onChange={e => { setSearch(e.target.value); setSelectedRowKeys([]); }}
          style={{ width: 300 }}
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
      <Table<QueueItem>
        dataSource={filtered}
        rowKey="id"
        rowSelection={{
          selectedRowKeys,
          onChange: keys => setSelectedRowKeys(keys),
        }}
        columns={columns}
        pagination={{
          showQuickJumper: true,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          defaultPageSize: 20,
          showTotal: (total, range) => `共 ${range[0]}/${total} 条`,
        }}
        size="small"
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: '暂无请求队列' }}
      />
    </div>
  );
}
