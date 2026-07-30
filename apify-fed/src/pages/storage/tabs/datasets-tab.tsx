/**
 * DatasetsTab — 数据集 Tab
 *
 * 使用 antd Table 直接渲染数据集列表，支持搜索、筛选、分页、批量删除、导出等操作。
 */
import { useList } from '@refinedev/core';
import { App, Dropdown, Flex, Input, Space, Spin, Table, Typography, Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar } from '@/components';
import type { BulkAction } from '@/components';
import type { Dataset } from '@/types';

import { EXPORT_FORMATS } from '../constants';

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
   组件
   ================================================================ */

export default function DatasetsTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: { isLoading: loading, refetch: refresh = () => {} } = {}, result: { data = [] } = {} } = useList<Dataset>({ resource: 'datasets', pagination: { mode: 'off' } });

  /* ── 列表状态（搜索/选择） ── */

  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /* ── 过滤 ── */

  const filtered = useMemo(
    () => data.filter(d => {
      if (search) {
        const q = search.toLowerCase();
        return d.id.toLowerCase().includes(q) || (d.name || '').toLowerCase().includes(q);
      }
      return true;
    }),
    [data, search],
  );

  /* ── 删除单个 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除数据集',
      content: `确定删除「${name || id}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          const r = await fetch(`/api/datasets/${id}`, { method: 'DELETE' });
          const j = await r.json();
          if (j.error_code === 0) {
            message.success('已删除');
            refresh();
          } else {
            message.error(j.msg || '删除失败');
          }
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
      content: `确定删除选中的 ${selectedRowKeys.length} 个数据集吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            const r = await fetch(`/api/datasets/${id}`, { method: 'DELETE' });
            const j = await r.json();
            if (j.error_code === 0) success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个数据集`);
        setSelectedRowKeys([]);
        refresh();
      },
    });
  }, [selectedRowKeys, modal, message, refresh]);

  /* ── 导出 ── */

  const handleExport = useCallback((id: string, fmt: string) => {
    window.open(`/api/datasets/${id}/export?format=${fmt}`, '_blank');
  }, []);

  /* ── 列定义 ── */

  const columns: ColumnsType<Dataset> = useMemo(() => [
    {
      key: 'id',
      title: 'ID',
      width: 320,
      render: (_, record) => (
        <Button type="link" size="small"
          onClick={e => { navigate(`/apify/storage/datasets/${record.id}`); }}
        >
          {record.id}
        </Button>
      ),
    },
    {
      key: 'name',
      title: '名称',
      dataIndex: 'name',
    },
    {
      key: 'itemCount',
      title: '条目数',
      align: 'right',
      dataIndex: 'itemCount',
    },
    {
      key: 'storageBytes',
      title: '大小',
      align: 'right',
      render: (_, record) => fmtBytes((record as Dataset & { storageBytes?: number }).storageBytes || 0),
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
      width: 180, title: '操作',
      render: (_, record) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => navigate(`/apify/storage/datasets/${record.id}`)}>查看详情</Button>
          <Dropdown
            menu={{
              items: EXPORT_FORMATS.map(f => ({
                key: f.key,
                label: f.label,
                onClick: () => handleExport(record.id, f.key),
              })),
            }}
            trigger={['click']}
          >
            <Button type="link" size="small">导出</Button>
          </Dropdown>
          <Button type="link" size="small" danger onClick={() => handleDelete(record.id, record.name)}>删除</Button>
        </Space>
      ),
    },
  ], [navigate, handleExport, handleDelete]);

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
        数据集用于存储结构化数据，可导出为 JSON、JSONL、CSV、Excel 或 HTML 等格式。{' '}
        <a href="https://docs.apify.com/platform/storage/dataset" target="_blank" style={{ color: '#246dff' }} rel="noreferrer">了解更多</a>
      </Text>
      <Text type="secondary" style={{ display: 'block', marginBottom: '1.2rem' }}>
        未命名的数据集将在 7 天后自动删除。{' '}
        <a href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a>
      </Text>

      {/* 搜索框 + 批量操作 */}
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
      <Table<Dataset>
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
        locale={{ emptyText: '暂无数据集' }}
      />
    </div>
  );
}
