'use client';

import { useOne, useCustomMutation } from '@refinedev/core';
import { Suspense, useMemo } from 'react';
import { useParams, useNavigate, Outlet, useLocation } from 'react-router';
import { Page, StrokeIcon, ICONS } from '@/components';
import { cn } from '@/components/lib/cn';
import { BTN_SECONDARY, BTN_PRIMARY } from '@/components/lib/styles';
import PageLoader from '@/components/page-loader';
import type { Task } from '@/types';

interface TabDef { path: string; label: string; icon: React.ReactNode }
const TABS: TabDef[] = [
  { path: 'input', label: '输入', icon: <StrokeIcon d={ICONS.play} /> },
  { path: 'information', label: '信息', icon: <StrokeIcon d={ICONS.info} /> },
  { path: 'runs', label: '运行记录', icon: <StrokeIcon d={ICONS.runs} /> },
  { path: 'integrations', label: '集成', icon: <StrokeIcon d={ICONS.integrations} /> },
  { path: 'monitoring', label: '监控', icon: <StrokeIcon d={ICONS.refresh} /> },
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
          <div className="mb-3 flex flex-wrap items-center gap-5 text-xl text-neutral-500">
            {actorId && <span>执行器：{actorId}</span>}
            {task?.lastRunStatus && <span>状态：{task.lastRunStatus}</span>}
            {task?.lastRunAt && <span>上次运行：{new Date(task.lastRunAt).toLocaleString('sv-SE').replace('T', ' ')}</span>}
            {task?.isPublic && <span>公开</span>}
          </div>
          <p className="m-0 text-xl text-neutral-500">{task?.description || '暂无描述'}</p>
        </>
      )}
      actions={(
        <div className="flex gap-3">
          <button onClick={async () => {
            if (!taskId) return;
            try {
              const result = await runTask({ url: `/tasks/${taskId}/run`, method: 'post', values: {} });
              const runId = result?.data as unknown as string;
              if (runId) navigate(`/apify/actors/runs/${runId}#log`);
            } catch { /* ignore */ }
          }} className={BTN_PRIMARY}><StrokeIcon d={ICONS.play} /> 运行</button>
          <button className={BTN_SECONDARY}>API <StrokeIcon d={ICONS.chevronDown} /></button>
        </div>
      )}
      tabs={TABS.map(t => ({ key: t.path, label: t.label, icon: t.icon }))}
      activeTab={currentTab}
      onTabChange={(key) => navigate(`/apify/actors/tasks/${taskId}/${key}`)}
    >
        {loading ? <PageLoader /> : <Suspense fallback={<PageLoader />}><Outlet /></Suspense>}
    </Page>
  );
}
