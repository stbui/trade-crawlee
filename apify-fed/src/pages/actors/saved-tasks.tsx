'use client';

/**
 * Actor Saved Tasks 页 — 显示与此 Actor 关联的定时任务
 */

import { useList, useDelete, useCustomMutation } from '@refinedev/core';
import { SearchOutlined, PlayCircleOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons';
import { Input, Button, Table, Space, Tooltip, message, Popconfirm } from 'antd';
import { useState, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import { THEME, StatusBadgeIcon } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Task } from '@/types';

/* ================================================================
   样式
   ================================================================ */

const ToolRow = styled.div`
  display: flex; align-items: center; gap: 1rem; margin-bottom: 1.2rem; flex-wrap: wrap;
`;

const PageTitle = styled.h2`
  font-size: 1.8rem; font-weight: 600; margin: 0; color: ${THEME.text};
`;

/* ================================================================
   工具函数
   ================================================================ */

function fmtDate(t: string | undefined | null): string {
  if (!t) return '—';
  const d = new Date(t);
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace('T', ' ').slice(0, 16);
}

/* ================================================================
   主组件
   ================================================================ */

const PAGE_SIZE = 20;

export default function ActorSavedTasksPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();

  // ── 数据 ──
  const { query: q, result: r } = useList<Task>({
    resource: 'tasks',
    pagination: { mode: 'off' },
    filters: actorId ? [{ field: 'actorId', operator: 'eq', value: actorId }] : undefined,
  });
  const { mutateAsync: runTask } = useCustomMutation();
  const { mutateAsync: deleteTask } = useDelete();
  const tasks = (r?.data ?? []) as Task[];
  const loading = q?.isLoading ?? false;

  const [search, setSearch] = useState('');

  // ── 删除任务 ──
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = useCallback(async (taskId: string) => {
    setDeletingId(taskId);
    try {
      await deleteTask({ resource: 'tasks', id: taskId });
      message.success('任务已删除');
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  }, [deleteTask]);

  // ── 运行任务 ──
  const handleRun = useCallback(async (taskId: string) => {
    try {
      await runTask({ url: `/tasks/${taskId}/run`, method: 'post', values: {} });
    } catch { /* runTask 内部已提示错误 */ }
  }, [runTask]);

  // ── 过滤 ──
  const list = useMemo(() => {
    let data = tasks || [];
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(t => t.name.toLowerCase().includes(q));
    }
    return data;
  }, [tasks, search]);

  // ── 列定义 ──
  const columns = useMemo(() => [
    {
      title: '任务名称',
      dataIndex: 'name',
      key: 'name',
      width: 220,
      render: (v: string, r: Task) => (
        <a onClick={() => navigate(`/apify/actors/tasks/${r.id}`)} style={{ fontWeight: 500, cursor: 'pointer' }}>
          {v}
        </a>
      ),
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (v: string) => v || '—',
    },
    {
      title: '运行次数',
      dataIndex: 'totalRuns',
      key: 'totalRuns',
      width: 100,
      align: 'right' as const,
      sorter: (a: Task, b: Task) => (a.totalRuns || 0) - (b.totalRuns || 0),
      render: (v: number) => <span style={{ color: THEME.text }}>{v ?? 0}</span>,
    },
    {
      title: '上次运行状态',
      dataIndex: 'lastRunStatus',
      key: 'lastRunStatus',
      width: 140,
      render: (v: string | undefined) =>
        v ? <StatusBadgeIcon status={v} /> : <span style={{ color: THEME.textMuted }}>—</span>,
    },
    {
      title: '上次运行时间',
      dataIndex: 'lastRunAt',
      key: 'lastRunAt',
      width: 170,
      sorter: (a: Task, b: Task) =>
        new Date(a.lastRunAt || 0).getTime() - new Date(b.lastRunAt || 0).getTime(),
      render: (v: string) => <span style={{ color: THEME.textMuted, fontSize: '1.2rem' }}>{fmtDate(v)}</span>,
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      sorter: (a: Task, b: Task) =>
        new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
      render: (v: string) => <span style={{ color: THEME.textMuted, fontSize: '1.2rem' }}>{fmtDate(v)}</span>,
    },
    {
      title: '操作',
      key: 'action',
      width: 200,
      render: (_: unknown, r: Task) => {
        const stopClick = (e: React.MouseEvent) => e.stopPropagation();
        return (
          <Space size="small" onClick={stopClick}>
            <Tooltip title="运行任务">
              <Button type="link" size="small" icon={<PlayCircleOutlined />}
                loading={false}
                onClick={() => handleRun(r.id)}>
                运行
              </Button>
            </Tooltip>
            <Tooltip title="查看详情">
              <Button type="link" size="small" icon={<EyeOutlined />}
                onClick={() => navigate(`/apify/actors/tasks/${r.id}`)}>
                详情
              </Button>
            </Tooltip>
            <Popconfirm
              title="确认删除"
              description={`确定要删除任务「${r.name}」吗？`}
              onConfirm={() => handleDelete(r.id)}
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
            >
              <Tooltip title="删除任务">
                <Button type="link" size="small" danger icon={<DeleteOutlined />}
                  loading={deletingId === r.id}>
                  删除
                </Button>
              </Tooltip>
            </Popconfirm>
          </Space>
        );
      },
    },
  ], [navigate, handleRun, handleDelete, deletingId]);

  if (loading && !list.length) return <PageLoader />;

  return (
    <div style={{ padding: 16 }}>
      <ToolRow>
        <PageTitle>已保存的任务</PageTitle>
        <Input
          placeholder="搜索任务名称..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: 240 }}
          allowClear
        />
        <div style={{ flex: 1 }} />
      </ToolRow>

      <Table
        rowKey="id"
        dataSource={list}
        columns={columns}
        size="small"
        pagination={{
          pageSize: PAGE_SIZE,
          showSizeChanger: false,
          showQuickJumper: true,
          showTotal: (total) => `共 ${total} 个任务`,
        }}
        onRow={(record) => ({
          onClick: () => navigate(`/apify/actors/tasks/${record.id}`),
          style: { cursor: 'pointer' },
        })}
        locale={{ emptyText: '暂无已保存的任务' }}
      />
    </div>
  );
}
