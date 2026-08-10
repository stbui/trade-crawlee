/**
 * DatasetsTab — 数据集 Tab
 *
 * 数据集列表：搜索、分页、行选择批量删除、导出。
 */
import { useList } from '@refinedev/core';
import { Button, Dropdown, Empty, Flex, Input, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, TableSkeleton } from '@/components';
import type { BulkAction } from '@/components';
import { useDeleteConfirm } from '@/hooks/use-delete-confirm';
import type { Dataset } from '@/types';
import { getToken } from '@/lib/api-client';
import { api } from "@/utils/resource";

import { EXPORT_FORMATS } from '../constants';
import { PAGINATION, StoreDescription, fmtBytes, useStoreFilter } from './shared';
import { fmtDateTime } from '@/utils/format';

const { Text } = Typography;

/** 搜索匹配文本（模块级稳定函数） */
const toText = (d: Dataset) => `${d.id} ${d.name || ''}`;

export default function DatasetsTab() {
  const navigate = useNavigate();
  const { confirmDelete, confirmBatchDelete } = useDeleteConfirm();
  const { query: { isLoading: loading, refetch: refresh = () => {} } = {}, result: { data = [] } = {} } = useList<Dataset>({ resource: 'datasets', pagination: { mode: 'off' } });
  const { search, setSearch, filtered } = useStoreFilter(data, toText);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /* ── 删除单个 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    confirmDelete({
      subject: '数据集',
      name: name || id,
      apiUrl: api.dataset(id),
      onDone: refresh,
    });
  }, [confirmDelete, refresh]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(() => {
    if (!selectedRowKeys.length) return;
    confirmBatchDelete({
      subject: '数据集',
      apiUrl: api.dataset,
      ids: selectedRowKeys as string[],
      onDone: () => { setSelectedRowKeys([]); refresh(); },
    });
  }, [selectedRowKeys, confirmBatchDelete, refresh]);

  /* ── 导出 ── */

  const handleExport = useCallback((id: string, fmt: string) => {
    window.open(`${api.datasetDownload(id, fmt)}&token=${getToken()}`, '_blank');
  }, []);

  /* ── 列定义 ── */

  const columns: ColumnsType<Dataset> = useMemo(() => [
    {
      key: 'id',
      title: 'ID',
      width: 320,
      render: (_, record) => (
        <Button type="link" size="small" className="p-0 font-mono"
          onClick={e => { e.stopPropagation(); navigate(`/apify/storage/datasets/${record.id}`); }}
        >
          {record.id}
        </Button>
      ),
    },
    {
      key: 'name',
      title: '名称',
      dataIndex: 'name',
      render: (name: string) => name || <Text type="secondary">未命名</Text>,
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
      render: (_, record) => fmtBytes(record.stats?.storageBytes),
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
      width: 180,
      title: '操作',
      render: (_, record) => (
        <Space size={0} onClick={e => e.stopPropagation()}>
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
    return <TableSkeleton rows={5} />;
  }

  /* ── 渲染 ── */

  return (
    <div>
      <StoreDescription
        retention={<>未命名的数据集将在 7 天后自动删除。{' '}<a className="link-primary" href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a></>}
      >
        数据集用于存储结构化数据，可导出为 JSON、JSONL、CSV、Excel 或 HTML 等格式。{' '}
        <a className="link-primary" href="https://docs.apify.com/platform/storage/dataset" target="_blank" rel="noreferrer">了解更多</a>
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
        <Text type="secondary" className="font-medium">{filtered.length} 个数据集</Text>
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
        pagination={PAGINATION}
        size="small"
        scroll={{ x: 'max-content' }}
        onRow={(record) => ({
          className: 'cursor-pointer',
          onClick: () => navigate(`/apify/storage/datasets/${record.id}`),
        })}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={search ? '没有匹配的数据集' : '暂无数据集'}
            />
          ),
        }}
      />
    </div>
  );
}
