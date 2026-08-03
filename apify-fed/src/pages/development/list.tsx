'use client';

/**
 * DevelopmentTable — 我的执行器表格（自包含：数据请求 + 筛选 + 批量操作 + 行内操作）
 *
 * 职责内聚：Refine useList 数据层、自定义执行器过滤、搜索/状态筛选/选择状态、
 * 批量删除、单条删除、列配置与表格展示全部在本组件内完成。
 */

import { PlusOutlined, SearchOutlined, EyeOutlined, DeleteOutlined } from '@ant-design/icons';
import { useList } from '@refinedev/core';
import { App, Table, Typography, Button, Space, Flex, Input, Tag, Empty, Avatar, Select, Card, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, StatusBadgeIcon, TableSkeleton } from '@/components';
import type { BulkAction } from '@/components';
import type { Actor } from '@/types';
import { apiFetch } from '@/lib/api-client';

const { Text } = Typography;

/** 状态筛选选项 */
const STATUS_FILTERS = [
  { value: '', label: '全部状态' },
  { value: 'succeeded', label: '成功' },
  { value: 'failed', label: '失败' },
  { value: 'running', label: '运行中' },
  { value: 'pending', label: '等待中' },
];

/** 时间格式化 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return dayjs(t).format('YYYY-MM-DD HH:mm');
}

// ─── 表格组件 ───

export function DevelopmentTable() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  // ── Refine useList：获取执行器列表 ──
  const { query: __q, result: __r } = useList<Actor>({ resource: 'actors', pagination: { mode: 'off' } });
  const { isLoading, refetch } = __q ?? {};
  const actors = (__r?.data ?? []) as Actor[];
  const loading = isLoading;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /** 自定义执行器过滤 + 搜索 + 状态筛选 */
  const filtered = useMemo(() => {
    let list = actors.filter(a =>
      a.category === 'custom' || a.sourceType === 'custom' ||
      a.sourceType === 'script' || !a.sourceType,
    );
    if (statusFilter) list = list.filter(a => (a.lastRunStatus || '') === statusFilter);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(a => a.name?.toLowerCase().includes(q) || a.id?.toLowerCase().includes(q));
    }
    return list;
  }, [actors, search, statusFilter]);

  /** 单个删除 */
  const handleDeleteActor = useCallback((record: Actor) => {
    modal.confirm({
      title: '删除执行器',
      content: `确定删除「${record.name}」吗？此操作不可撤销。`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        try {
          await apiFetch(`/v2/acts/${record.id}`, { method: 'DELETE' });
          message.success('已删除');
          refetch();
        } catch { /* apiFetch 已提示错误 */ }
      },
    });
  }, [message, modal, refetch]);

  /** 批量删除 */
  const handleBatchDelete = useCallback(async () => {
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${selectedRowKeys.length} 个执行器吗？`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await apiFetch(`/v2/acts/${id}`, { method: 'DELETE' });
            success++;
          } catch { /* 忽略 */ }
        }
        message.success(`已删除 ${success} 个执行器`);
        setSelectedRowKeys([]);
        refetch();
      },
    });
  }, [selectedRowKeys, modal, message, refetch]);

  const bulkActions: BulkAction[] = useMemo(
    () => [{ label: '删除选中', onClick: handleBatchDelete, danger: true }],
    [handleBatchDelete],
  );

  /** 列定义 */
  const columns: ColumnsType<Actor> = useMemo(() => [
    {
      title: '名称', key: 'name', width: 320,
      sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
      render: (_, record) => (
        <Flex align="center" gap={8}>
          {record.icon
            ? <Avatar src={record.icon} size={28} shape="square" />
            : <Avatar size={28} shape="square" className="bg-line text-muted">
              {record.name?.charAt(0)?.toUpperCase() || '?'}
            </Avatar>
          }
          <div className="leading-[1.3] min-w-0">
            <a onClick={() => navigate(`/apify/actors/${record.id}`)} className="font-medium">
              {record.name}
            </a>
            <div>
              <Text type="secondary" className="text-xs">
                {record.name?.toLowerCase().replace(/\s+/g, '-') || record.id}
              </Text>
              <Tag className="ml-1 text-xs leading-4">Own</Tag>
            </div>
          </div>
        </Flex>
      ),
    },
    {
      title: '创建时间', key: 'createdAt', width: 150,
      sorter: (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
      render: (_, record) => <Text type="secondary">{fmtTime(record.createdAt)}</Text>,
    },
    {
      title: '修改时间', key: 'updatedAt', width: 150,
      sorter: (a, b) => new Date(a.modifiedAt || 0).getTime() - new Date(b.modifiedAt || 0).getTime(),
      render: (_, record) => <Text type="secondary">{fmtTime(record.modifiedAt)}</Text>,
    },
    {
      title: '默认构建', key: 'version', width: 120,
      render: (_, record) => (
        <a onClick={() => navigate(`/apify/actors/${record.id}/builds/latest`)}>
          latest / v{record.version || 1}
        </a>
      ),
    },
    {
      title: '总运行数', dataIndex: 'totalRuns', key: 'totalRuns', width: 100, className: 'r',
      sorter: (a, b) => (a.totalRuns || 0) - (b.totalRuns || 0),
      render: (count: number, record: Actor) => (
        <a onClick={() => navigate(`/apify/actors/${record.id}/runs`)}>{count || 0}</a>
      ),
    },
    {
      title: '上次运行', key: 'lastRunAt', width: 150,
      sorter: (a, b) => (a.lastRunAt || '').localeCompare(b.lastRunAt || ''),
      render: (_, record) => <Text type="secondary">{fmtTime(record.lastRunAt)}</Text>,
    },
    {
      title: '运行状态', key: 'lastRunStatus', width: 110,
      render: (_, record) => {
        if (!record.lastRunStatus) return <Text type="secondary">—</Text>;
        return <StatusBadgeIcon status={record.lastRunStatus} />;
      },
    },
    {
      title: '操作', key: 'action', width: 140, fixed: 'right' as const,
      render: (_, record) => (
        <Space size={2} onClick={e => e.stopPropagation()}>
          <Tooltip title="查看详情">
            <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => navigate(`/apify/actors/${record.id}`)}>查看</Button>
          </Tooltip>
          <Tooltip title="删除执行器">
            <Button type="text" size="small" icon={<DeleteOutlined />} danger onClick={() => handleDeleteActor(record)}>删除</Button>
          </Tooltip>
        </Space>
      ),
    },
  ], [navigate, handleDeleteActor]);

  if (loading) return <TableSkeleton />;

  return (
    <div className="flex flex-col gap-2">
      {/* 工具栏 */}
      <Flex justify="space-between" align="center" wrap className="gap-2">
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder="搜索执行器..." allowClear
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-[220px]"
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_FILTERS}
            className="w-[110px]"
          />
          <BulkActionBar selectedCount={selectedRowKeys.length} onClear={() => setSelectedRowKeys([])} actions={bulkActions} />
        </Space>
        <Space>
          <Text type="secondary" className="font-medium">{filtered.length} 个执行器</Text>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/actors/new')}>新建执行器</Button>
        </Space>
      </Flex>

      {/* 表格 */}
      {filtered.length === 0 ? (
        <Card>
          <Empty description={search || statusFilter ? '没有匹配的执行器' : '暂无自定义执行器'} />
        </Card>
      ) : (
        <Table<Actor>
          rowKey="id" columns={columns} dataSource={filtered}
          scroll={{ x: 'max-content' }} size="small"
          pagination={{
            defaultPageSize: 20, pageSizeOptions: [10, 20, 50, 100],
            showSizeChanger: true, showQuickJumper: true,
            showTotal: (total) => `共 ${total} 条`,
          }}
          rowSelection={{ selectedRowKeys, onChange: (keys) => setSelectedRowKeys(keys) }}
          onRow={(record) => ({ className: 'cursor-pointer', onClick: () => navigate(`/apify/actors/${record.id}`) })}
          locale={{ emptyText: <Empty description="暂无执行器" /> }}
        />
      )}
    </div>
  );
}
