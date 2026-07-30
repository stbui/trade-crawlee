'use client';

/**
 * Actor Runs 列表页 — 对齐 console.apify.com/actors/:id/runs（已迁移至 Refine 数据层）
 */

import { SearchOutlined, StopOutlined, ReloadOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons';
import { useList, useDelete, useCustomMutation } from '@refinedev/core';
import { Input, Select, Button, Table, Space, Tooltip, message } from 'antd';
import { useState, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import PageLoader from '@/components/page-loader';
import type { Run } from '@/types';

/* ================================================================
   样式
   ================================================================ */

const ToolRow = styled.div`
  display: flex; align-items: center; gap: 1rem; margin-bottom: 1.2rem; flex-wrap: wrap;
`;

const StatusChip = styled.span<{ $bg: string; $fg: string }>`
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.2rem 0.6rem; border-radius: 0.4rem;
  background: ${p => p.$bg}; color: ${p => p.$fg};
  font-size: 1.2rem; font-weight: 500;
`;

/* ================================================================
   工具
   ================================================================ */

const STATUS_CONF: Record<string, { bg: string; fg: string; label: string }> = {
  succeeded: { bg: '#e6f7e6', fg: '#1a7d1a', label: '成功' },
  failed: { bg: '#ffe6e6', fg: '#c41e1e', label: '失败' },
  running: { bg: '#e6f0ff', fg: '#1a5cc4', label: '运行中' },
  aborted: { bg: '#fff3e6', fg: '#c47a1a', label: '已中止' },
  timeout: { bg: '#fff3e6', fg: '#c47a1a', label: '超时' },
  ready: { bg: '#f0f0f0', fg: '#666', label: '就绪' },
  pending: { bg: '#f0f0f0', fg: '#666', label: '等待中' },
};

function fmtDate(t: string | undefined | null): string {
  if (!t) return '—';
  const d = new Date(t);
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace('T', ' ').slice(0, 16);
}

function fmtDuration(ms: number | undefined | null): string {
  if (ms == null) return '—';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m${s > 0 ? `${s  }s` : ''}`;
}

/* ================================================================
   主组件
   ================================================================ */

const STATUS_FILTERS = [
  { value: '', label: '全部状态' },
  { value: 'running', label: '运行中' },
  { value: 'succeeded', label: '成功' },
  { value: 'failed', label: '失败' },
  { value: 'aborted', label: '已中止' },
  { value: 'timeout', label: '超时' },
];

const PAGE_SIZE = 20;

export default function ActorRunsPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();

  // ── Refine useList ──
  const { query: __q, result: __r } = useList<Run>({
    resource: `actors/${actorId}/runs`,
    pagination: { mode: 'off' },
  });
  const { isLoading, refetch } = __q ?? {};
  const runs = (__r?.data ?? []) as Run[];
  const loading = isLoading;

  // ── Refine mutations ──
  const { mutateAsync: deleteRun } = useDelete();
  const { mutateAsync: customMutate } = useCustomMutation();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const handleRetry = useCallback(async (run: Run) => {
    try {
      const result = await customMutate({
        url: `/actors/${actorId}/runs`,
        method: 'post',
        values: { input: run.input ?? {} },
      });
      const newRunId = (result?.data as Record<string, unknown> | undefined)?.runId as string;
      if (newRunId) {
        refetch();
        navigate(`/apify/actors/${actorId}/runs/${newRunId}`);
      }
    } catch {
      message.error('重试失败');
    }
  }, [actorId, customMutate, refetch, navigate]);

  const handleAbort = useCallback(async (runId: string) => {
    try {
      await customMutate({ url: `/runs/${runId}/abort`, method: 'post', values: {} });
      message.success('已发送中止请求');
      refetch();
    } catch {
      message.error('中止失败');
    }
  }, [customMutate, message, refetch]);

  const handleDelete = useCallback(async (run: Run) => {
    if (!actorId) return;
    try {
      await deleteRun({ resource: 'runs', id: run.id, successNotification: false });
      refetch();
    } catch {
      message.error('删除失败');
    }
  }, [actorId, deleteRun, refetch, message]);

  const list = useMemo(() => {
    let data = runs || [];
    if (statusFilter) data = data.filter(r => r.status === statusFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(r => String(r.runNumber).includes(q));
    }
    return data;
  }, [runs, search, statusFilter]);

  const renderActionButtons = useCallback((run: Run) => {
    const stopClick = (e: React.MouseEvent) => e.stopPropagation();

    return (
      <Space size="small" onClick={stopClick}>
        <Tooltip title="查看详情">
          <Button type="link" size="small" icon={<EyeOutlined />}
            onClick={() => navigate(`/apify/actors/${actorId}/runs/${run.id}`)}>
            详情
          </Button>
        </Tooltip>
        {(run.status === 'running' || run.status === 'pending') && (
          <Tooltip title="中止运行">
            <Button type="link" size="small" danger icon={<StopOutlined />}
              onClick={() => handleAbort(run.id)}>
              中止
            </Button>
          </Tooltip>
        )}
        {(run.status === 'failed' || run.status === 'aborted' || run.status === 'timeout') && (
          <Tooltip title="重新运行">
            <Button type="link" size="small" icon={<ReloadOutlined />}
              onClick={() => handleRetry(run)}>
              重试
            </Button>
          </Tooltip>
        )}
        {run.status !== 'running' && (
          <Tooltip title="删除此运行记录">
            <Button type="link" size="small" danger icon={<DeleteOutlined />}
              onClick={() => handleDelete(run)}>
              删除
            </Button>
          </Tooltip>
        )}
      </Space>
    );
  }, [actorId, navigate, handleAbort, handleRetry, handleDelete]);

  const columns = useMemo(() => [
    {
      title: '#',
      dataIndex: 'runNumber',
      key: 'runNumber',
      width: 60,
      sorter: (a: Run, b: Run) => a.runNumber - b.runNumber,
      render: (v: number) => <span style={{ color: 'rgb(109,113,120)', fontFamily: 'monospace' }}>{v}</span>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (_: string, r: Run) => {
        const sc = STATUS_CONF[r.status] || STATUS_CONF.pending;
        return <>
          <StatusChip $bg={sc.bg} $fg={sc.fg}>{sc.label}</StatusChip>
          {r.statusMessage && <div style={{ fontSize: '1.1rem', color: 'rgb(109,113,120)', marginTop: '0.2rem' }}>{r.statusMessage.substring(0, 60)}</div>}
        </>;
      },
    },
    {
      title: '结果',
      dataIndex: 'itemsCount',
      key: 'itemsCount',
      align: 'right' as const,
      sorter: (a: Run, b: Run) => (a.itemsCount || 0) - (b.itemsCount || 0),
      render: (v: number) => <span style={{ fontWeight: 500, color: 'rgb(31,33,35)' }}>{v ?? 0}</span>,
    },
    {
      title: '用量',
      key: 'usage',
      align: 'right' as const,
      render: (_: unknown, r: Run) =>
        r.usageUsd != null && r.usageUsd > 0
          ? <span style={{ color: 'rgb(109,113,120)' }}>${r.usageUsd.toFixed(3)}</span>
          : <span style={{ color: 'rgb(109,113,120)' }}>—</span>,
    },
    {
      title: '开始时间',
      dataIndex: 'startedAt',
      key: 'startedAt',
      sorter: (a: Run, b: Run) => new Date(a.startedAt || 0).getTime() - new Date(b.startedAt || 0).getTime(),
      render: (v: string) => <span style={{ color: 'rgb(109,113,120)', fontSize: '1.2rem' }}>{fmtDate(v)}</span>,
    },
    {
      title: '结束时间',
      key: 'finishedAt',
      render: (_: unknown, r: Run) => <span style={{ color: 'rgb(109,113,120)', fontSize: '1.2rem' }}>{fmtDate(r.finishedAt)}</span>,
    },
    {
      title: '耗时',
      dataIndex: 'durationMs',
      key: 'durationMs',
      sorter: (a: Run, b: Run) => (a.durationMs || 0) - (b.durationMs || 0),
      render: (v: number) => <span style={{ color: 'rgb(109,113,120)' }}>{fmtDuration(v)}</span>,
    },
    {
      title: '构建',
      key: 'build',
      render: (_: unknown, r: Run) => <span style={{ color: 'rgb(109,113,120)' }}>{r.buildNumber || '-'}</span>,
    },
    {
      title: '来源',
      key: 'origin',
      render: (_: unknown, r: Run) => <span style={{ color: 'rgb(109,113,120)' }}>{r.origin || r.triggerType || '-'}</span>,
    },
    {
      title: '内存',
      key: 'memory',
      render: (_: unknown, r: Run) => <span style={{ color: 'rgb(109,113,120)' }}>{r.memoryMb ? `${r.memoryMb} MB` : '-'}</span>,
    },
    {
      title: '操作',
      key: 'action',
      width: 220,
      render: (_: unknown, r: Run) => renderActionButtons(r),
    },
  ], [renderActionButtons]);

  const onSearchChange = (v: string) => { setSearch(v); };
  const onStatusChange = (v: string) => { setStatusFilter(v); };

  if (loading && !list.length) return <PageLoader />;

  return (
    <div style={{ padding: 16 }}>
      <ToolRow>
        <Input
          placeholder="搜索运行编号..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={e => onSearchChange(e.target.value)}
          style={{ width: 240 }}
          allowClear
        />
        <Select
          value={statusFilter}
          onChange={onStatusChange}
          options={STATUS_FILTERS}
          style={{ width: 140 }}
          size="small"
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
          showTotal: (total) => `${total} recent run${total !== 1 ? 's' : ''}`,
        }}
        onRow={(record) => ({
          onClick: () => navigate(`/apify/actors/${actorId}/runs/${record.id}`),
          style: { cursor: 'pointer' },
        })}
        locale={{ emptyText: '暂无运行记录' }}
      />
    </div>
  );
}
