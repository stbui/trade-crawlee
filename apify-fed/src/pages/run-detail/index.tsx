'use client';

import {
  TableOutlined,
  FileTextOutlined,
  CodeOutlined,
  DatabaseOutlined,
  EyeOutlined,
  ApiOutlined,
} from '@ant-design/icons';
import { App, Tabs, Badge, Button, Skeleton, Result, Card, Space, Flex, theme } from 'antd';
import { useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router';

import { useOne, useList, useCustomMutation } from '@refinedev/core';

import { RunHeader } from './components/RunHeader';
import { useSSELog, useRunPolling, useDatasetFields, useRunActions } from './hooks';
import { Input } from './input';
import { Log } from './log';
import { ExportModalContent, ApiModalContent, IntegrateModalContent } from './modals';
import { Output } from './output';
import { Storage } from './storage';
import { LiveViewTab, IntegrationsTab } from './tabs';
import type { TabDef } from './utils';
import type { Run, Actor } from '../../types';

export default function RunDetailPage({ runId: propRunId, onBack }: { runId?: string; onBack?: () => void } = {}) {
  const { runId: paramRunId } = useParams<{ runId: string }>();
  const runId = propRunId ?? paramRunId;
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { modal, message } = App.useApp();
  const { token } = theme.useToken();

  const { query: runQ, result: runResult } = useOne({ resource: 'runs', id: runId ?? '', queryOptions: { enabled: !!runId } });
  const { mutateAsync: abortMutation } = useCustomMutation();
  const { mutateAsync: retryMutation } = useCustomMutation();
  const run = runResult as Run | null;
  const loading = runQ?.isLoading ?? false;
  const refetchRun = runQ?.refetch ?? (() => {});

  const datasetId = run?.datasetId || '';
  const { query: dsQuery, result: dsResult } = useList({
    resource: datasetId ? `datasets/${datasetId}/items` : '',
    pagination: { mode: 'off' },
    queryOptions: { enabled: !!datasetId },
  });
  const datasetItems = (dsResult?.data ?? []) as any[];
  const datasetTotal = dsResult?.total ?? 0;
  const dsLoading = dsQuery?.isLoading ?? false;

  // 邻居 runs — 获取最近 runs 列表定位 prev/next
  // TODO: 替换为轻量 API 端点只返回 prev/next ID
  const { result: neighborResult } = useList({
    resource: 'runs',
    pagination: { pageSize: 20, currentPage: 1 },
    queryOptions: { enabled: !!runId },
  });
  const neighborItems = (neighborResult?.data ?? []) as any[];
  const runIdx = neighborItems.findIndex((r: any) => r.id === runId);
  const prevRun = runIdx < neighborItems.length - 1 ? neighborItems[runIdx + 1]?.id : null;
  const nextRun = runIdx > 0 ? neighborItems[runIdx - 1]?.id : null;

  const baseRunPath = run?.actorId ? `/apify/actors/${run.actorId}/runs` : '/apify/actors/runs';
  const activeTab = hash?.replace('#', '') || 'output';

  const abortRun = async (id: string) => {
    await abortMutation({ url: `/runs/${id}/abort`, method: 'post', values: {} });
  };
  const retryRun = async (r: any, fromStart: boolean): Promise<string | undefined> => {
    const result = await retryMutation({ url: `/actors/${r.actorId}/runs`, method: 'post', values: { input: r.input ?? {}, fromStart } });
    return (result?.data as any)?.runId as string | undefined;
  };

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [viewKey, setViewKey] = useState('overview');
  const [outFormat, setOutFormat] = useState<'table' | 'json'>('table');
  const [showDetails, setShowDetails] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showApi, setShowApi] = useState(false);
  const [showIntegrate, setShowIntegrate] = useState(false);

  const { handleAction, actionMenuItems } = useRunActions({
    run, retryRun, abortRun, refetchRun, navigate, modal, message, baseRunPath,
  });

  const { liveLogs, logStatus, logRef } = useSSELog(runId, activeTab);
  useRunPolling(runId, run?.status, refetchRun, () => dsQuery?.refetch?.());

  const { allFields, viewGroups, visibleFields } = useDatasetFields(datasetItems || [], viewKey);

  const { result: schemaActor } = useOne({ resource: 'actors', id: run?.actorId ?? '', queryOptions: { enabled: !!run?.actorId } });
  const outputSchema = (schemaActor as Actor | undefined)?.outputSchema as Record<string, unknown> | undefined;

  if (loading) return (
    <Card variant="borderless" styles={{ body: { padding: token.paddingLG } }}>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Skeleton.Input active style={{ width: 200 }} />
        <Skeleton active paragraph={{ rows: 1 }} />
        <div>
          <Skeleton.Input active style={{ width: 400 }} />
          <Skeleton active paragraph={{ rows: 6 }} />
        </div>
      </Space>
    </Card>
  );

  if (!run) return (
    <Flex justify="center" align="center" style={{ minHeight: '60vh' }}>
      <Result
        status="404"
        title="运行记录不存在"
        subTitle="该运行记录不存在或已被删除"
        extra={<Button type="primary" onClick={() => navigate('/apify/actors/runs')}>返回运行记录</Button>}
      />
    </Flex>
  );

  const tabs: TabDef[] = [
    { k: 'output', label: '输出', icon: <TableOutlined />, badge: datasetTotal > 0 ? datasetTotal : undefined },
    { k: 'log', label: '日志', icon: <FileTextOutlined /> },
    { k: 'input', label: '输入', icon: <CodeOutlined /> },
    { k: 'storage', label: '存储', icon: <DatabaseOutlined /> },
    { k: 'live-view', label: '实时视图', icon: <EyeOutlined />, disabled: run.status !== 'running' },
    { k: 'integrations', label: '触发集成', icon: <ApiOutlined />, badge: 0 },
  ];

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <RunHeader
        run={run}
        prevRun={prevRun}
        nextRun={nextRun}
        baseRunPath={baseRunPath}
        showDetails={showDetails}
        onShowDetails={setShowDetails}
        onBack={() => onBack ? onBack() : navigate(run.actorId ? `/apify/actors/${run.actorId}/runs` : '/apify/actors/runs')}
        onNavigate={navigate}
        onPrevRun={() => prevRun && navigate(`${baseRunPath}/${prevRun}`)}
        onNextRun={() => nextRun && navigate(`${baseRunPath}/${nextRun}`)}
        onShowApi={() => setShowApi(true)}
        onShowExport={() => setShowExport(true)}
        onShowIntegrate={() => setShowIntegrate(true)}
        actionMenuItems={actionMenuItems}
        onAction={handleAction}
      />

      <Tabs
        activeKey={activeTab}
        onChange={k => navigate(`#${k}`, { replace: true })}
        items={tabs.map(t => ({
          key: t.k,
          disabled: t.disabled,
          label: (
            <Space size={4}>
              {t.icon}
              {t.label}
              {t.badge !== undefined && <Badge count={t.badge} size="small" />}
            </Space>
          ),
        }))}
      />

      <div style={{ display: activeTab === 'output' ? 'flex' : 'none', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <Output
          run={run}
          datasetId={datasetId}
          datasetItems={datasetItems || []}
          datasetTotal={datasetTotal}
          dsLoading={dsLoading}
          page={page}
          pageSize={pageSize}
          setPage={setPage}
          setPageSize={setPageSize}
          viewKey={viewKey}
          setViewKey={setViewKey}
          outFormat={outFormat}
          setOutFormat={setOutFormat}
          visibleFields={visibleFields}
          allFields={allFields}
          viewGroups={viewGroups}
          outputSchema={outputSchema}
        />
      </div>
      {activeTab === 'log' && <Log liveLogs={liveLogs} logStatus={logStatus} logRef={logRef} />}
      {activeTab === 'input' && <Input run={run} />}
      {activeTab === 'storage' && <Storage datasetId={datasetId} datasetTotal={datasetTotal} run={run} />}
      {activeTab === 'live-view' && <LiveViewTab run={run} />}
      {activeTab === 'integrations' && <IntegrationsTab run={run} />}

      {showExport && <ExportModalContent datasetId={datasetId} onClose={() => setShowExport(false)} />}
      {showApi && <ApiModalContent run={run} onClose={() => setShowApi(false)} />}
      {showIntegrate && (
        <IntegrateModalContent
          actorId={run?.actorId}
          onClose={() => setShowIntegrate(false)}
          onNavigate={(p) => { setShowIntegrate(false); navigate(p); }}
        />
      )}
    </div>
  );
}
