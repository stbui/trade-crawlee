'use client';

/**
 * Apify 已保存任务列表页 — antd v6 重构（已迁移至 Refine 数据层）
 *
 * 表格：名称 | 执行器 | 上次运行 | 运行状态 | 修改时间 | 操作
 */

import {
  PlusOutlined, SearchOutlined,
} from '@ant-design/icons';
import { useList, useDelete } from '@refinedev/core';
import {
  App, Table, Card, Typography, Button, Space, Flex, Input, Tag, Empty,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, RowActions } from '@/components';
import type { BulkAction } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Task } from '@/types';

const { Text, Title, Paragraph } = Typography;

/** 格式化时间 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

/** 状态标签配置 */
const STATUS_CONF: Record<string, { label: string; color: string }> = {
  SUCCEEDED: { label: '成功', color: 'success' },
  FAILED: { label: '失败', color: 'error' },
  RUNNING: { label: '运行中', color: 'processing' },
  PENDING: { label: '等待中', color: 'warning' },
  READY: { label: '就绪', color: 'default' },
  ABORTED: { label: '已中止', color: 'default' },
  TIMEOUT: { label: '超时', color: 'error' },
};

export default function TasksPage() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  // ── Refine useList：获取任务列表 ──
  const { query: __q, result: __r } = useList<Task>({
    resource: 'tasks',
    pagination: { mode: 'off' },
  });
  const { isLoading, refetch } = __q ?? {};
  const tasks = (__r?.data ?? []) as Task[];
  const loading = isLoading;

  // ── Refine useDelete ──
  const { mutateAsync: deleteTask } = useDelete();

  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 搜索过滤
  const filtered = useMemo(() => {
    if (!tasks) return [];
    if (!search) return tasks;
    const q = search.toLowerCase();
    return tasks.filter(
      (t: Task) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.actorName || '').toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q),
    );
  }, [tasks, search]);

  // 批量删除
  const handleBatchDelete = useCallback(async () => {
    const count = selectedRowKeys.length;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${count} 个任务吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await deleteTask({ resource: 'tasks', id: id as string, successNotification: false });
            success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个任务`);
        setSelectedRowKeys([]);
        refetch();
      },
    });
  }, [selectedRowKeys, deleteTask, modal, message, refetch]);

  // 单个删除
  const handleDelete = useCallback((record: Task) => {
    modal.confirm({
      title: '删除任务',
      content: `确定删除「${record.name || record.id}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteTask({ resource: 'tasks', id: record.id, successNotification: false });
          message.success('已删除');
          refetch();
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [deleteTask, message, modal, refetch]);

  const bulkActions: BulkAction[] = [
    { label: '批量删除', onClick: handleBatchDelete, danger: true },
  ];

  // 列定义
  const columns: ColumnsType<Task> = useMemo(() => [
    {
      title: '名称',
      key: 'name',
      width: 260,
      sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
      render: (_, record) => (
        <a onClick={() => navigate(`/apify/actors/tasks/${record.id}`)} style={{ fontWeight: 500 }}>
          {record.name || <Text type="secondary">未命名</Text>}
        </a>
      ),
    },
    {
      title: '执行器',
      key: 'actorName',
      width: 200,
      sorter: (a, b) => (a.actorName || '').localeCompare(b.actorName || ''),
      render: (_, record) => (
        <Text type="secondary">{record.actorName || '—'}</Text>
      ),
    },
    {
      title: '上次运行',
      dataIndex: 'lastRunAt',
      key: 'lastRunAt',
      width: 170,
      sorter: (a, b) => (a.lastRunAt || '').localeCompare(b.lastRunAt || ''),
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '运行状态',
      dataIndex: 'lastRunStatus',
      key: 'lastRunStatus',
      width: 110,
      sorter: (a, b) => (a.lastRunStatus || '').localeCompare(b.lastRunStatus || ''),
      render: (status: string) => {
        const conf = STATUS_CONF[status] || { label: status || '就绪', color: 'default' };
        return <Tag color={conf.color}>{conf.label}</Tag>;
      },
    },
    {
      title: '修改时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 170,
      sorter: (a, b) => (a.updatedAt || '').localeCompare(b.updatedAt || ''),
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      fixed: 'right',
      render: (_, record) => (
        <RowActions items={[
          { key: 'view', label: '查看详情', onClick: () => navigate(`/apify/actors/tasks/${record.id}`) },
          { key: 'delete', label: '删除', danger: true, onClick: () => handleDelete(record) },
        ]} />
      ),
    },
  ], [navigate, handleDelete]);

  if (loading) return <PageLoader />;

  return (
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      {/* 页面头部 */}
      <Flex justify="space-between" align="center" style={{ marginBottom: '0.8rem' }}>
        <Title level={4} style={{ fontWeight: 650, margin: 0 }}>已保存任务</Title>
        <Space>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/actors/new')}>
            新建任务
          </Button>
          <Button>API</Button>
        </Space>
      </Flex>
      <Paragraph type="secondary" style={{ marginBottom: '1.6rem' }}>
        任务是已保存的执行器配置，可重复使用、定时执行或共享给团队成员。
      </Paragraph>

      {/* 筛选区 */}
      <Flex justify="space-between" align="center" wrap style={{ marginBottom: 12, gap: 8 }}>
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder="搜索任务名称或执行器..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: 260 }}
            allowClear
          />
          <BulkActionBar
            selectedCount={selectedRowKeys.length}
            onClear={() => setSelectedRowKeys([])}
            actions={bulkActions}
          />
        </Space>
        <Text type="secondary" style={{ fontWeight: 500 }}>
          {filtered.length} 个任务
        </Text>
      </Flex>

      {/* 表格 */}
      {filtered.length === 0 ? (
        <Card>
          <Empty description={search ? '没有匹配的任务' : '暂无已保存任务'} />
        </Card>
      ) : (
        <Table<Task>
          rowKey="id"
          columns={columns}
          dataSource={filtered}
          loading={loading}
          scroll={{ x: 'max-content' }}
          size="small"
          pagination={{
            defaultPageSize: 20,
            pageSizeOptions: [10, 20, 50, 100],
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `共 ${total} 条`,
          }}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys),
          }}
          onRow={(record) => ({
            style: { cursor: 'pointer' },
            onClick: () => navigate(`/apify/actors/tasks/${record.id}`),
          })}
          locale={{ emptyText: <Empty description="暂无任务" /> }}
        />
      )}
    </Card>
  );
}
