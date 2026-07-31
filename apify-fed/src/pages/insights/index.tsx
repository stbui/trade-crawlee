'use client';

/**
 * Apify Insights 页 — 总览
 *
 * 所有数据来自后端真实 API：
 * - 统计卡片: GET /api/stats
 * - 运行趋势图: GET /api/stats/daily-runs
 * - 运行状态分布: 从 stats 实时计算
 */

import {
  BarChartOutlined, DollarOutlined,
} from '@ant-design/icons';
import { useOne, useList } from '@refinedev/core';
import {
  Card, Typography, Button, Space, Flex, Row, Col, Tabs, Progress, Tooltip, Spin,
} from 'antd';
import { Suspense, useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { Page, StatCard } from '@/components';
import PageLoader from '@/components/page-loader';


const { Text, Title, Paragraph } = Typography;

/* ================================================================
   统计卡片
   ================================================================ */

type StatCardItem = {
  label: string
  value: string | number
  sub: string
  color?: string
}

function fmt(n: number | undefined | null, suffix = ''): string | number {
  if (n == null) return '—';
  if (suffix === 'ms' && n > 0) return `${(n / 1000).toFixed(1)}s`;
  if (suffix === '%') return `${n}%`;
  return n.toLocaleString();
}

/* ================================================================
   总览 Tab
   ================================================================ */

function OverviewContent() {
  const { query: _sq, result: _sr } = useOne<any>({ resource: 'stats' });
  const s = _sr ?? null;
  const statsLoading = _sq?.isLoading ?? false;
  const { query: _dq, result: _dr } = useList<any>({ resource: 'stats/daily-runs', filters: [{ field: 'days', operator: 'eq', value: 14 }], pagination: { mode: 'off' } });
  const dailyRuns = _dr?.data ?? [];
  const dailyLoading = _dq?.isLoading ?? false;

  const statCards: StatCardItem[] = useMemo(() => [
    { label: '执行器总数', value: fmt(s?.totalActors), sub: '含私有和公共' },
    { label: '活跃执行器', value: fmt(s?.activeActors), sub: '近 7 天有运行' },
    { label: '总运行次数', value: fmt(s?.totalRuns), sub: '自创建以来' },
    { label: '今日运行', value: fmt(s?.todayRuns), sub: new Date().toLocaleDateString('zh-CN', { weekday: 'short' }) },
    { label: '成功率', value: fmt(s?.successRate, '%'), sub: 'succeeded / total', color: '#22b455' },
    { label: '平均耗时', value: fmt(s?.avgDurationMs, 'ms'), sub: '近 10 次运行' },
    { label: '数据集', value: fmt(s?.totalDatasets), sub: '存储执行结果' },
    { label: 'KV 存储', value: fmt(s?.totalKvStores), sub: '键值存储数' },
  ], [s]);

  // 运行状态分布（从真实统计数据计算）
  const statusData = useMemo(() => {
    const succ = s?.succeededRuns ?? 0;
    const fail = s?.failedRuns ?? 0;
    const runn = s?.runningRuns ?? 0;
    const total = succ + fail + runn;
    if (total === 0) return [];
    const pct = (v: number) => Math.round((v / total) * 100);
    return [
      { label: '成功', value: succ, pct: pct(succ), color: '#22b455', bg: '#e6ffed' },
      { label: '失败', value: fail, pct: pct(fail), color: '#e03c31', bg: '#fff2f0' },
      { label: '运行中', value: runn, pct: pct(runn), color: '#246dff', bg: '#e6f4ff' },
    ];
  }, [s]);

  // 趋势图数据
  const maxVal = useMemo(() => Math.max(...dailyRuns.map(d => d.count), 1), [dailyRuns]);

  return (
    <>
      {/* 统计卡片网格 */}
      <Row gutter={[12, 12]} className="mb-6">
        {statsLoading
          ? <Col span={24}><div className="py-12 text-center"><Spin /></div></Col>
          : statCards.map(card => (
            <Col xs={12} sm={12} md={6} key={card.label}>
              <StatCard label={card.label} value={card.value} sub={card.sub} color={card.color} size="2xl" />
            </Col>
          ))
        }
      </Row>

      {/* 趋势 + 状态分布 */}
      <Row gutter={12}>
        <Col xs={24} md={12}>
          <Card size="small" title="近 14 日运行趋势">
            {dailyLoading ? (
              <Flex justify="center" className="h-[150px] pt-[60px]"><Spin /></Flex>
            ) : dailyRuns.length === 0 ? (
              <div className="flex h-[150px] items-center justify-center">暂无运行数据</div>
            ) : (
              <>
                <div className="flex h-[150px] items-end gap-1 pt-5">
                  {dailyRuns.map(d => (
                    <Tooltip key={d.date} title={`${d.date}: ${d.count} 次`}>
                      <div className="flex flex-1 flex-col items-center gap-1">
                        <div style={{ height: `${(d.count / maxVal) * 100}%`, minHeight: d.count > 0 ? 4 : 0, background: d.count > maxVal * 0.8 ? '#246dff' : '#246dff80' }} className="w-full rounded-t-sm transition-[height] duration-300" />
                        <span className="text-[10px] text-neutral-500">{d.date.slice(5)}</span>
                      </div>
                    </Tooltip>
                  ))}
                </div>
                <Flex justify="space-between" className="mt-2">
                  <span className="text-[10px] text-neutral-500">{dailyRuns[0]?.date ?? ''}</span>
                  <span className="text-[10px] text-neutral-500">{dailyRuns[dailyRuns.length - 1]?.date ?? ''}</span>
                </Flex>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card size="small" title="运行状态分布">
            {statusData.length === 0 ? (
              <div className="flex h-[150px] items-center justify-center">暂无运行数据</div>
            ) : (
              <div className="mt-2">
                {statusData.map(s => (
                  <div key={s.label} className="mb-3">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="inline-block w-12 text-sm text-neutral-600">{s.label}</span>
                      <Progress
                        percent={s.pct}
                        showInfo={false}
                        strokeColor={s.color}
                        size="small"
                        className="flex-1 m-0"
                      />
                      <span className="inline-block w-8 text-right text-sm font-semibold">{s.value}</span>
                      <span className="inline-block w-12 text-right text-xs text-neutral-500">{s.pct}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </Col>
      </Row>
    </>
  );
}

/* ================================================================
   主页面
   ================================================================ */

const TABS_CONFIG = [
  { key: '', label: '总览', icon: <BarChartOutlined /> },
  { key: 'monetization', label: '变现', icon: <DollarOutlined /> },
];

export default function InsightsPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const activeTab = TABS_CONFIG.find(t => t.key && pathname.endsWith(`/${t.key}`))?.key || '';

  const onTabChange = (key: string) => {
    navigate(`/apify/my/insights/${key}`, { replace: true });
  };

  return (
    <Page
      title="数据洞察"
      description="追踪平台用量、变现和性能指标。"
      tabs={TABS_CONFIG.map(t => ({ key: t.key, label: t.label, icon: t.icon }))}
      activeTab={activeTab}
      onTabChange={onTabChange}
    >
      {activeTab === '' ? (
        <OverviewContent />
      ) : (
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      )}
    </Page>
  );
}
