'use client';

import {
  TableOutlined,
  FileTextOutlined,
  CodeOutlined,
  DatabaseOutlined,
  EyeOutlined,
  ApiOutlined,
} from '@ant-design/icons';
import { App, Tabs, Badge, Button, Result, Space, Flex } from 'antd';
import type { TabsProps } from 'antd';
import { useCallback, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router';

import { useOne, useList, useCustomMutation } from '@refinedev/core';

import { DetailSkeleton } from '@/components';

import { RunHeader } from './components/RunHeader';
import { useSSELog, useRunPolling, useDatasetFields, useRunActions } from './hooks';
import { Input } from './input';
import { Log } from './log';
import { ExportModalContent, ApiModalContent, IntegrateModalContent } from './modals';
import { Output } from './output';
import { Storage } from './storage';
import { LiveViewTab, IntegrationsTab } from './tabs';
import type { Run, Actor, DatasetItem } from '../../types';

/** 可用 tab key（hash 路由） */
const TAB_KEYS = ['output', 'log', 'input', 'storage', 'live-view', 'integrations'];

export default function RunDetailPage({ runId: propRunId, onBack }: { runId?: string; onBack?: () => void } = {}) {
  const { runId: paramRunId } = useParams<{ runId: string }>();
  const runId = propRunId ?? paramRunId;
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { modal, message } = App.useApp();

  const { query: runQ, result: runResult } = useOne<Run>({ resource: 'runs', id: runId ?? '', queryOptions: { enabled: !!runId } });
  const { mutateAsync: abortMutation } = useCustomMutation();
  const { mutateAsync: retryMutation } = useCustomMutation();
  const run = runResult ?? null;
  const loading = runQ?.isLoading ?? false;
  const refetchRun = runQ?.refetch ?? (() => { });

  const datasetId = run?.defaultDatasetId || '';
  const { query: dsQuery, result: dsResult } = useList<DatasetItem>({
    resource: datasetId ? `datasets/${datasetId}/items` : '',
    pagination: { mode: 'off' },
    queryOptions: { enabled: !!datasetId },
    // 数据集已被删除（404）时页面展示空态而非全局报错；其他错误保留默认提示
    errorNotification: (error) => ((error as { statusCode?: number })?.statusCode === 404 ? false : undefined),
  });
  const datasetItems = dsResult?.data ?? [];
  const datasetTotal = dsResult?.total ?? 0;
  const dsLoading = dsQuery?.isLoading ?? false;

  // 运行引用的数据集可能已被删除（Storage 页删除）→ 输出/存储子页降级为空态，不再请求
  const datasetMissing = !!datasetId && (dsQuery?.error as { statusCode?: number } | undefined)?.statusCode === 404;
  const effectiveDatasetId = datasetMissing ? '' : datasetId;

  // 邻居 runs — 获取最近 runs 列表定位 prev/next
  // TODO: 替换为轻量 API 端点只返回 prev/next ID
  // 邻居 runs：只需前后两条定位 prev/next（TODO: 替换为轻量 API 端点）
  const { result: neighborResult } = useList<Run>({
    resource: 'runs',
    pagination: { pageSize: 10, currentPage: 1 },
    queryOptions: { enabled: !!runId },
  });
  const neighborItems = neighborResult?.data ?? [];
  const runIdx = neighborItems.findIndex((r: any) => r.id === runId);
  const prevRun = runIdx < neighborItems.length - 1 ? neighborItems[runIdx + 1]?.id : null;
  const nextRun = runIdx > 0 ? neighborItems[runIdx - 1]?.id : null;

  // crawler run 无详情子路由（crawler 详情只有 4 个 tab）→ 详情页走全局路径；
  // 返回按钮回 crawler 运行记录列表
  const isCrawlerRun = !!run?.crawlerId;
  const baseRunPath = run?.actorId ? `/apify/actors/${run.actorId}/runs` : '/apify/actors/runs';
  const backPath = isCrawlerRun ? `/apify/crawlers/${run.crawlerId}/runs` : baseRunPath;
  const rawTab = hash?.replace('#', '') || 'output';
  const activeTab = (TAB_KEYS.includes(rawTab) ? rawTab : 'output') as (typeof TAB_KEYS)[number];

  const abortRun = useCallback(async (id: string) => {
    await abortMutation({ url: `/actor-runs/${id}/abort`, method: 'post', values: {} });
  }, [abortMutation]);
  const retryRun = useCallback(async (r: Run, fromStart: boolean): Promise<string | undefined> => {
    // crawler run → /v2/crawlers/:id/runs；actor run → /v2/acts/:id/runs
    const url = r.crawlerId ? `/crawlers/${r.crawlerId}/runs` : `/acts/${r.actorId}/runs`;
    const result = await retryMutation({ url, method: 'post', values: { input: r.input ?? {}, fromStart } });
    return (result?.data as any)?.id as string | undefined;
  }, [retryMutation]);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [viewKey, setViewKey] = useState('overview');
  const [outFormat, setOutFormat] = useState<'table' | 'json'>('table');
  const [showExport, setShowExport] = useState(false);
  const [showApi, setShowApi] = useState(false);
  const [showIntegrate, setShowIntegrate] = useState(false);

  const { handleAction, actionMenuItems } = useRunActions({
    run, retryRun, abortRun, refetchRun, navigate, modal, message, baseRunPath,
  });

  const { liveLogs, logStatus, logRef, truncated } = useSSELog(runId, activeTab);
  useRunPolling(runId, run?.status, refetchRun, () => dsQuery?.refetch?.());

  const { allFields, viewGroups, visibleFields } = useDatasetFields(datasetItems || [], viewKey);

  const { result: schemaActor } = useOne<Actor>({ resource: 'actors', id: run?.actorId ?? '', queryOptions: { enabled: !!run?.actorId } });
  const outputSchema = schemaActor?.outputSchema as Record<string, unknown> | undefined;

  if (loading) return <DetailSkeleton />;

  if (!run) return (
    <Flex justify="center" align="center" className="min-h-[60vh]">
      <Result
        status="404"
        title="运行记录不存在"
        subTitle="该运行记录不存在或已被删除"
        extra={<Button type="primary" onClick={() => navigate('/apify/actors/runs')}>返回运行记录</Button>}
      />
    </Flex>
  );

  /** tab 切换：同步 URL hash */
  const handleTabChange = (key: string) => navigate(`#${key}`, { replace: true });

  /** antd Tabs items（规范：每个 tab 直接定义 label 与 children，无中间分发） */
  const tabItems: TabsProps['items'] = [
    {
      key: 'output',
      label: (
        <Space size={4}>
          <TableOutlined />
          输出
          {datasetTotal > 0 && <Badge count={datasetTotal} size="small" />}
        </Space>
      ),
      children: (
        <div className="flex h-full min-h-0 flex-col">
          <Output
            run={run}
            datasetId={effectiveDatasetId}
            datasetMissing={datasetMissing}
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
      ),
    },
    {
      key: 'log',
      label: (
        <Space size={4}>
          <FileTextOutlined />
          日志
        </Space>
      ),
      children: (
        <div className="flex h-full min-h-0 flex-col">
          <Log liveLogs={liveLogs} logStatus={logStatus} logRef={logRef} truncated={truncated} />
        </div>
      ),
    },
    {
      key: 'input',
      label: (
        <Space size={4}>
          <CodeOutlined />
          输入
        </Space>
      ),
      children: (
        <div className="flex h-full min-h-0 flex-col">
          <Input run={run} />
        </div>
      ),
    },
    {
      key: 'storage',
      label: (
        <Space size={4}>
          <DatabaseOutlined />
          存储
        </Space>
      ),
      children: (
        <div className="flex h-full min-h-0 flex-col">
          <Storage datasetId={effectiveDatasetId} datasetTotal={datasetTotal} run={run} />
        </div>
      ),
    },
    {
      key: 'live-view',
      label: (
        <Space size={4}>
          <EyeOutlined />
          实时视图
        </Space>
      ),
      disabled: run.status !== 'running',
      children: (
        <div className="flex h-full min-h-0 flex-col">
          <LiveViewTab run={run} />
        </div>
      ),
    },
    {
      key: 'integrations',
      label: (
        <Space size={4}>
          <ApiOutlined />
          触发集成
        </Space>
      ),
      children: (
        <div className="flex h-full min-h-0 flex-col">
          <IntegrationsTab run={run} />
        </div>
      ),
    },
  ];

  return (
    <div className="flex h-screen flex-col">
      <RunHeader
        run={run}
        prevRun={prevRun}
        nextRun={nextRun}
        baseRunPath={baseRunPath}
        onBack={() => onBack ? onBack() : navigate(backPath)}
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
        onChange={handleTabChange}
        items={tabItems}
      />

      {showExport && <ExportModalContent datasetId={effectiveDatasetId} onClose={() => setShowExport(false)} />}
      {showApi && <ApiModalContent run={run} onClose={() => setShowApi(false)} />}
      {showIntegrate && (
        <IntegrateModalContent
          actorId={isCrawlerRun ? run?.crawlerId : run?.actorId}
          onClose={() => setShowIntegrate(false)}
          onNavigate={(p) => { setShowIntegrate(false); navigate(p); }}
        />
      )}
    </div>
  );
}
