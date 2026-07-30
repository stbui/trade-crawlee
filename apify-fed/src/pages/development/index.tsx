'use client';

/**
 * DevelopmentPage — 我的执行器列表页
 *
 * 职责单一：
 * - 工具函数：时间格式化
 * - 单元格渲染函数：纯函数
 * - 列配置工厂：createDevColumns
 * - DevelopmentPage：薄层编排
 */

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { useList, useDelete } from '@refinedev/core';
import { App, Table, Typography, Button, Space, Flex, Input, Tag, Empty, Avatar, Select, Card } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router';

import type { BulkAction } from '@/components';
import { BulkActionBar, RowActions, StatusBadgeIcon, THEME } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

const { Text, Title } = Typography;

// ─── 工具函数 ───

function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

// ─── Hook：筛选/选择 状态管理 ───

function useDevFilters(actors: Actor[]) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const resetFilters = useCallback(() => {
    setSelectedRowKeys([]);
  }, []);

  const handleSearch = useCallback((v: string) => {
    setSearch(v);
    resetFilters();
  }, [resetFilters]);

  const handleStatusFilter = useCallback((v: string | undefined) => {
    setStatusFilter(v);
    resetFilters();
  }, [resetFilters]);

  const filtered = useMemo(() => {
    let r = actors;
    if (search) {
      const q = search.toLowerCase();
      r = r.filter(a => a.name?.toLowerCase().includes(q) || a.id?.toLowerCase().includes(q));
    }
    if (statusFilter) r = r.filter(a => (a.lastRunStatus || '') === statusFilter);
    return r;
  }, [actors, search, statusFilter]);

  return { search, handleSearch, statusFilter, handleStatusFilter, selectedRowKeys, setSelectedRowKeys, filtered };
}

// ─── 单元格渲染函数 ───

function renderNameCell(record: Actor, onNavigate: (path: string) => void) {
  return (
    <Flex align="center" gap={8}>
      {record.icon
        ? <Avatar src={record.icon} size={28} shape="square" />
        : <Avatar size={28} shape="square" style={{ backgroundColor: '#e6e8ea', color: '#999' }}>
          {record.name?.charAt(0)?.toUpperCase() || '?'}
        </Avatar>
      }
      <div style={{ lineHeight: 1.3, minWidth: 0 }}>
        <a onClick={() => onNavigate(`/apify/actors/${record.id}`)} style={{ fontWeight: 500 }}>
          {record.name}
        </a>
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {record.name?.toLowerCase().replace(/\s+/g, '-') || record.id}
          </Text>
          <Tag style={{ marginLeft: 4, fontSize: 10, lineHeight: '16px' }}>Own</Tag>
        </div>
      </div>
    </Flex>
  );
}

function renderTimeCell(t: string) {
  return <Text type="secondary">{fmtTime(t)}</Text>;
}

function renderBuildCell(record: Actor, onNavigate: (path: string) => void) {
  return (
    <a onClick={() => onNavigate(`/apify/actors/${record.id}/builds/latest`)}>
      latest / v{record.version || 1}
    </a>
  );
}

function renderActionsCell(record: Actor, handlers: { onView: (id: string) => void; onDelete: (record: Actor) => void }) {
  return (
    <RowActions items={[
      { key: 'view', label: '查看详情', onClick: () => handlers.onView(record.id) },
      { key: 'delete', label: '删除', danger: true, onClick: () => handlers.onDelete(record) },
    ]} />
  );
}

// ─── 列配置工厂 ───

function createDevColumns(
  navigate: ReturnType<typeof useNavigate>,
  handleDeleteActor: (record: Actor) => void,
): ColumnsType<Actor> {
  return [
    {
      title: '名称', key: 'name', width: 320,
      sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
      render: (_, record) => renderNameCell(record, navigate),
    },
    {
      title: '修改时间', key: 'updatedAt', width: 170,
      sorter: (a, b) => new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime(),
      render: (_, record) => renderTimeCell(record.updatedAt),
    },
    {
      title: '默认构建', key: 'version', width: 120,
      render: (_, record) => renderBuildCell(record, navigate),
    },
    {
      title: '总运行数', dataIndex: 'totalRuns', key: 'totalRuns', width: 100, className: 'r',
      sorter: (a, b) => (a.totalRuns || 0) - (b.totalRuns || 0),
      render: (count: number, record: Actor) => (
        <a onClick={() => navigate(`/apify/actors/${record.id}/runs`)}>{count || 0}</a>
      ),
    },
    {
      title: '上次运行', key: 'lastRunAt', width: 170,
      sorter: (a, b) => (a.lastRunAt || '').localeCompare(b.lastRunAt || ''),
      render: (_, record) => renderTimeCell(record.lastRunAt),
    },
    {
      title: '运行状态', key: 'lastRunStatus', width: 110,
      render: (_, record) => {
        if (!record.lastRunStatus) return <Text type="secondary">—</Text>;
        return <StatusBadgeIcon status={record.lastRunStatus} />;
      },
    },
    {
      title: '操作', key: 'action', width: 80, fixed: 'right' as const,
      render: (_, record) => renderActionsCell(record, { onView: (id) => navigate(`/apify/actors/${id}`), onDelete: handleDeleteActor }),
    },
  ];
}

// ─── 主页面 ───

export default function DevelopmentPage() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: __q, result: __r } = useList<Actor>({ resource: 'actors', pagination: { mode: 'off' } });
  const { isLoading, refetch } = __q ?? {};
  const actors = (__r?.data ?? []) as Actor[];
  const loading = isLoading;
  const refresh = refetch;

  // 过滤出当前用户的执行器
  const list = useMemo(() =>
    ((actors as Actor[]) || []).filter(a =>
      a.category === 'custom' || a.sourceType === 'custom' ||
      a.sourceType === 'script' || !a.sourceType,
    ), [actors]);

  const { search, handleSearch, statusFilter, handleStatusFilter, selectedRowKeys, setSelectedRowKeys, filtered } = useDevFilters(list);

  /** 单个删除 */
  const handleDeleteActor = useCallback((record: Actor) => {
    modal.confirm({
      title: '删除执行器',
      content: `确定删除「${record.name}」吗？此操作不可撤销。`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        try {
          const r = await fetch(`/api/actors/${record.id}`, { method: 'DELETE' });
          const j = await r.json();
          if (j.error_code === 0) { message.success('已删除'); refresh(); }
          else message.error(j.msg || '删除失败');
        } catch { message.error('删除失败'); }
      },
    });
  }, [message, modal, refresh]);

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
            const r = await fetch(`/api/actors/${id}`, { method: 'DELETE' });
            const j = await r.json();
            if (j.error_code === 0) success++;
          } catch { /* 忽略 */ }
        }
        message.success(`已删除 ${success} 个执行器`);
        setSelectedRowKeys([]);
        refresh();
      },
    });
  }, [selectedRowKeys, modal, message, refresh]);

  const bulkActions: BulkAction[] = useMemo(
    () => [{ label: '删除选中', onClick: handleBatchDelete, danger: true }],
    [handleBatchDelete],
  );

  const columns = useMemo(
    () => createDevColumns(navigate, handleDeleteActor),
    [navigate, handleDeleteActor],
  );

  if (loading) return <PageLoader />;

  return (
    <div style={{ background: '#fff', minHeight: '100%', fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div style={{ padding: '1.829rem', borderBottom: `1px solid ${THEME.sep}` }}>
        <Flex justify="space-between" align="center">
          <Title level={3} style={{ margin: 0, fontWeight: 650 }}>我的执行器</Title>
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/actors/new')}>新建执行器</Button>
            <Button>API</Button>
          </Space>
        </Flex>
        <Text type="secondary" style={{ marginTop: 4, display: 'block' }}>
          执行器是网页抓取和自动化工具。
        </Text>
      </div>

      {/* 筛选栏 */}
      <Flex justify="space-between" align="center" style={{ padding: '1.2rem 2.4rem 0.8rem' }}>
        <Space>
          <Input
            prefix={<SearchOutlined />} placeholder="搜索执行器..." allowClear
            value={search} onChange={e => handleSearch(e.target.value)}
            style={{ width: 260 }}
          />
          <Select
            placeholder="运行状态" allowClear
            value={statusFilter} onChange={handleStatusFilter}
            style={{ width: 130 }}
            options={[
              { value: 'succeeded', label: '成功' },
              { value: 'failed', label: '失败' },
              { value: 'running', label: '运行中' },
              { value: 'pending', label: '等待中' },
            ]}
          />
        </Space>
        <Text type="secondary" style={{ fontWeight: 500 }}>
          {filtered.length} 个执行器
        </Text>
      </Flex>

      {/* 批量操作 */}
      <div style={{ padding: '0 2.4rem' }}>
        <BulkActionBar selectedCount={selectedRowKeys.length} onClear={() => setSelectedRowKeys([])} actions={bulkActions} />
      </div>

      {/* 表格 */}
      <div style={{ margin: '0 2.4rem' }}>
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
            onRow={(record) => ({ style: { cursor: 'pointer' }, onClick: () => navigate(`/apify/actors/${record.id}`) })}
            locale={{ emptyText: <Empty description="暂无执行器" /> }}
          />
        )}
      </div>
    </div>
  );
}
