'use client';

import { useOne, useCustomMutation } from '@refinedev/core';
import { Suspense, useMemo } from 'react';
import { useParams, useNavigate, Outlet, useLocation } from 'react-router';
import styled from 'styled-components';

import { THEME, StrokeIcon, ICONS } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Task } from '@/types';

const T = THEME;

const Page = styled.div`background:#fff;min-height:100%;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;font-size:16px;color:${T.text};`;
const ComplexHeader = styled.div`padding:1.829rem;`;
const HeaderTop = styled.div`display:flex;align-items:center;gap:0.8rem;margin-bottom:0.4rem;`;
const BackBtn = styled.button`background:none;border:none;cursor:pointer;color:${T.textMuted};padding:0.4rem;display:flex;&:hover{color:${T.text};}`;
const Title = styled.h1`font-size:2.286rem;line-height:2.743rem;font-weight:650;font-family:Inter,sans-serif;margin:0;flex:1;`;
const CornerBtns = styled.div`display:flex;gap:0.8rem;`;
const BtnPrimary = styled.button`display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;border:1px solid transparent;color:#fff;background:${T.primary};font-size:1.6rem;font-weight:500;font-family:Inter,sans-serif;height:32px;padding:0 12px;border-radius:6px;cursor:pointer;&:hover{background:${T.primaryHover};}`;
const BtnSecondary = styled.button`display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;border:1px solid ${T.border};color:${T.text};background:${T.bgMuted};font-size:1.6rem;font-weight:500;font-family:Inter,sans-serif;height:32px;padding:0 12px;border-radius:6px;cursor:pointer;&:hover{background:#e8e8e8;}`;
const Meta = styled.div`display:flex;align-items:center;gap:1.2rem;flex-wrap:wrap;font-size:1.371rem;color:${T.textMuted};margin-bottom:0.8rem;`;
const Desc = styled.p`font-size:1.371rem;color:${T.textMuted};margin:0;`;
const TabsContainer = styled.div`height:4.571rem;display:flex;padding:0.914rem 1.6rem;box-sizing:content-box;border-top:1px solid ${T.sep};border-bottom:1px solid ${T.sep};background:${T.bgMuted};`;
const Tablist = styled.div`display:flex;gap:0.4rem;overflow-x:auto;&::-webkit-scrollbar{display:none;}`;
const TabItem = styled.button<{$a:boolean}>`display:inline-flex;align-items:center;gap:0.4rem;flex-shrink:0;cursor:pointer;height:3.657rem;padding:0 0.914rem;border-radius:6px;background:${p=>p.$a?T.bg:'transparent'};border:1px solid ${p=>p.$a?T.border:'transparent'};color:${p=>p.$a?T.text:T.textMuted};font-size:1.371rem;font-weight:600;font-family:Inter,sans-serif;transition:all 0.12s;&:hover{background:${p=>p.$a?T.bg:T.chipBg};color:${T.text};}.tab-icon{display:flex;}`;
const Content = styled.div`padding:0 2.4rem;`;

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
    <Page>
      <ComplexHeader>
        <HeaderTop>
          <BackBtn onClick={() => navigate('/apify/actors/tasks')}>
            <StrokeIcon d={ICONS.arrowLeft} size={20} />
          </BackBtn>
          <Title>{taskName}</Title>
          <CornerBtns>
            <BtnPrimary onClick={async () => {
              if (!taskId) return;
              try {
                const result = await runTask({ url: `/tasks/${taskId}/run`, method: 'post', values: {} });
                const runId = result?.data as string;
                if (runId) navigate(`/apify/actors/runs/${runId}#log`);
              } catch { /* ignore */ }
            }}><StrokeIcon d={ICONS.play} /> 运行</BtnPrimary>
            <BtnSecondary>API <StrokeIcon d={ICONS.chevronDown} /></BtnSecondary>
          </CornerBtns>
        </HeaderTop>
        <Meta>
          {actorId && <span>执行器：{actorId}</span>}
          {task?.lastRunStatus && <span>状态：{task.lastRunStatus}</span>}
          {task?.lastRunAt && <span>上次运行：{new Date(task.lastRunAt).toLocaleString('sv-SE').replace('T', ' ')}</span>}
          {task?.isPublic && <span>公开</span>}
        </Meta>
        <Desc>{task?.description || '暂无描述'}</Desc>
      </ComplexHeader>
      <nav>
        <TabsContainer>
          <Tablist role="tablist">
            {TABS.map(tab => (
              <TabItem key={tab.path} $a={currentTab === tab.path}
                onClick={() => navigate(`/apify/actors/tasks/${taskId}/${tab.path}`)} role="tab">
                <span className="tab-icon">{tab.icon}</span>{tab.label}
              </TabItem>
            ))}
          </Tablist>
        </TabsContainer>
      </nav>
      <Content>
        {loading ? <PageLoader /> : <Suspense fallback={<PageLoader />}><Outlet /></Suspense>}
      </Content>
    </Page>
  );
}
