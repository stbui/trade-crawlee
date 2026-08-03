'use client';

/**
 * DashboardRunsTable — 仪表盘·运行记录卡片（自包含：数据请求 + Tab 切换 + antd 表格）
 *
 * 职责内聚：Refine useList 数据层、最近/定时 Tab 切换、状态样式映射、
 * 最近 5 条运行记录的表格展示（antd Table）。
 */

import { useList } from '@refinedev/core';
import { Table, Avatar, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router';

import { getStatusConf, StatusChip, EmptyState } from '@/components';
import { cn } from '@/components/lib/cn';
import { LINK_PRIMARY } from '@/components/lib/styles';
import type { Run } from '@/types';

const { Text } = Typography;

/** 运行状态对应的样式配置 */
const STATUS_STYLE: Record<string, { cls: string }> = {
  succeeded: { cls: 'bg-success-bg text-success' },
  failed: { cls: 'bg-failed-bg text-failed' },
  running: { cls: 'bg-running-bg text-running' },
  pending: { cls: 'bg-pending-bg text-pending' },
  aborted: { cls: 'bg-bg-muted text-muted' },
  timeout: { cls: 'bg-failed-bg text-failed' },
};
const getStatusStyle = (status: string) =>
  STATUS_STYLE[status.toLowerCase()] || { cls: 'bg-chip text-muted' };

/** 时间格式化 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return dayjs(t).format('YYYY-MM-DD HH:mm');
}

const TAB_BTN = 'cursor-pointer border-0 border-b-2 bg-transparent px-3 py-1.5 text-sm';

export function DashboardRunsTable({ tab, onTabChange }: { tab: string; onTabChange: (t: string) => void }) {
  const navigate = useNavigate();
  const { result: runsResult, query: runsQuery } = useList({ resource: 'runs', pagination: { mode: 'off' } });

  const allRuns = useMemo(() => {
    const runs = (runsResult?.data ?? []) as Run[];
    return runs.slice(0, 5);
  }, [runsResult]);

  const columns: ColumnsType<Run> = useMemo(() => [
    {
      title: '状态', key: 'status', width: 90,
      render: (_, r) => {
        const sc = getStatusConf(r.status);
        const ss = getStatusStyle(r.status);
        return <StatusChip label={sc.label} className={ss.cls} />;
      },
    },
    {
      title: '执行器', key: 'actor', minWidth: 200,
      render: (_, r) => (
        <div className="flex items-center gap-3">
          <Avatar size={24} shape="square" className="bg-chip text-muted text-sm">
            {(r.actorName || r.actorId || '?').charAt(0)}
          </Avatar>
          <div className="min-w-0">
            <a href="#" onClick={e => { e.preventDefault(); navigate(`/apify/actors/${r.actorId}`); }} className={LINK_PRIMARY}>
              {r.actorName || r.actorId}
            </a>
            <div className="text-xs text-muted">{(r as { origin?: string }).origin || r.triggerType}</div>
          </div>
        </div>
      ),
    },
    {
      title: '任务', key: 'task', width: 80,
      render: () => <Text type="secondary">—</Text>,
    },
    {
      title: '结果', dataIndex: 'itemsCount', key: 'itemsCount', width: 80, align: 'right',
      render: (v: number) => <Text>{v ?? '—'}</Text>,
    },
    {
      title: '开始时间', dataIndex: 'startedAt', key: 'startedAt', width: 150,
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '耗时', key: 'durationMs', width: 80, align: 'right',
      render: (_, r) => <Text type="secondary">{r.durationMs ? `${Math.round(r.durationMs / 1000)}s` : '—'}</Text>,
    },
  ], [navigate]);

  if (runsQuery?.isLoading) return null; // 外层 CardGridSkeleton 兜底

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      {allRuns.length === 0 ? (
        <EmptyState className="py-8">暂无运行记录</EmptyState>
      ) : (
        <Table<Run>
          rowKey="id"
          columns={columns}
          dataSource={allRuns}
          size="small"
          pagination={false}
          onRow={(r) => ({
            className: 'cursor-pointer',
            onClick: (e) => {
              if ((e.target as HTMLElement).closest('a, button')) return;
              navigate(`/apify/actors/runs/${r.id}`);
            },
          })}
          locale={{ emptyText: <EmptyState className="py-8">暂无运行记录</EmptyState> }}
        />
      )}
    </div>
  );
}
