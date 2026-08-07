'use client';

import { useOne, useCustomMutation } from '@refinedev/core';
import { Button, Result } from 'antd';
import { Suspense, useMemo } from 'react';
import { useParams, useNavigate, Outlet, useLocation } from 'react-router';
import { Page, StrokeIcon, ICONS } from '@/components';
import { fmtDateTime } from '@/utils/format';
import { cn } from '@/components/lib/cn';

import PageLoader from '@/components/page-loader';
import type { Task } from '@/types';

interface TabDef { path: string; label: string; icon: React.ReactNode }
const TABS: TabDef[] = [
  { path: 'input', label: '输入', icon: <StrokeIcon d={ICONS.play} /> },
  { path: 'runs', label: '运行记录', icon: <StrokeIcon d={ICONS.runs} /> },
];

export default function TaskDetailPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { query: _tq, result: _tr } = useOne<Task>({ resource: 'tasks', id: taskId!, queryOptions: { enabled: !!taskId } });
  const task = _tr ?? null;
  const loading = _tq?.isLoading ?? false;
  const { mutateAsync: runTask } = useCustomMutation();

  const currentTab = TABS.find(t => pathname.endsWith(`/${t.path}`))?.path || 'input';
  const taskName = task?.name || taskId || '任务';
  const actorId = task?.actorId || '';

  return (
    <Page
      title={taskName}
      backTo="/apify/actors/tasks"
      description={(
        <>
          <div className="mb-3 flex flex-wrap items-center gap-5 text-sm text-muted">
            {actorId && <span>执行器：{actorId}</span>}
            {task?.lastRunStatus && <span>状态：{task.lastRunStatus}</span>}
            {task?.lastRunAt && <span>上次运行：{fmtDateTime(task.lastRunAt, { seconds: true })}</span>}
            {task?.isPublic && <span>公开</span>}
          </div>
          <p className="m-0 text-sm leading-6 text-muted">{task?.description || '暂无描述'}</p>
        </>
      )}
      actions={(
        <div className="flex gap-3">
          <Button type="primary" size="middle" icon={<StrokeIcon d={ICONS.play} />} onClick={async () => {
            if (!taskId) return;
            try {
              const result = await runTask({ url: `/actor-tasks/${taskId}/runs`, method: 'post', values: {} });
              const runId = result?.data?.id as string | undefined;
              if (runId) navigate(`/apify/actors/runs/${runId}#log`);
            } catch { /* ignore */ }
          }}>运行</Button>
          <Button size="middle" iconPlacement="end" icon={<StrokeIcon d={ICONS.chevronDown} />}>API</Button>
        </div>
      )}
      tabs={TABS.map(t => ({ key: t.path, label: t.label, icon: t.icon }))}
      activeTab={currentTab}
      onTabChange={(key) => navigate(`/apify/actors/tasks/${taskId}/${key}`)}
    >
        {loading ? (
          <PageLoader />
        ) : _tq?.isError ? (
          <Result
            status="error"
            title="任务加载失败"
            subTitle="请检查网络连接后重试"
            extra={<Button type="primary" onClick={() => _tq?.refetch?.()}>重试</Button>}
          />
        ) : (
          <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
        )}
    </Page>
  );
}
