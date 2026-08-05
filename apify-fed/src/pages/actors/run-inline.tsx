'use client';

/**
 * Run 内嵌组件 — 复用 RunDetailView 核心组件
 *
 * 直接导入 run-detail 页面的 RunDetailView，传入 lastRun.id，
 * 在 Actor 源码页「运行」子标签中渲染完整的 Run 详情。
 */

import { PlayCircleOutlined } from '@ant-design/icons';
import { App, Empty, Button } from 'antd';
import { Suspense, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import RunDetailView from '@/pages/run-detail';
import { authHeaders } from '@/lib/api-client';
import { TableSkeleton } from '@/components';
import { useList, useInvalidate } from '@refinedev/core';
import type { Run } from '@/types';

interface Props {
  actorId: string
  /** 运行启动后的回调（用于通知父组件刷新数据） */
  onRun?: () => void
}

export default function RunInline({ actorId, onRun }: Props) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { query: q, result: r } = useList<Run>({
    resource: actorId ? `actors/${actorId}/runs` : 'runs',
    pagination: { mode: 'off' },
  });
  const invalidate = useInvalidate();
  const runs = (r?.data ?? []) as Run[];
  const loading = q?.isLoading ?? false;
  const [starting, setStarting] = useState(false);

  const lastRun: Run | null = useMemo(() => ((runs as Run[]) || [])[0] || null, [runs]);

  const handleStartRun = async () => {
    setStarting(true);
    try {
      const resp = await fetch(`/v2/acts/${actorId}/runs`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ input: {} }),
      });
      const j = await resp.json();
      if (j && j.data !== undefined) {
        message.success('已启动运行');
        invalidate({ resource: 'runs', invalidates: ['list'] });
        onRun?.();
      } else { message.error(j.msg || '启动失败'); setStarting(false); }
    } catch { message.error('请求失败'); setStarting(false); }
  };

  if (loading) return <TableSkeleton rows={5} />;

  if (!lastRun) {
    return (
      <Empty description="暂无运行记录" style={{ padding: 60 }}>
        <Button type="primary" icon={<PlayCircleOutlined />} onClick={handleStartRun} loading={starting}>
          启动第一个运行
        </Button>
      </Empty>
    );
  }

  return (
    <Suspense fallback={<TableSkeleton rows={5} />}>
      <RunDetailView runId={lastRun.id} onBack={() => navigate(`/apify/actors/${actorId}`)} />
    </Suspense>
  );
}
