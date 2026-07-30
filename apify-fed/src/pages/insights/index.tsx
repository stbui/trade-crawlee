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
      <Row gutter={[12, 12]} style={{ marginBottom: '1.6rem' }}>
        {statsLoading
          ? <Col span={24} style={{ textAlign: 'center', padding: '3rem 0' }}><Spin /></Col>
          : statCards.map(card => (
            <Col xs={12} sm={12} md={6} key={card.label}>
              <Card size="small" styles={{ body: { padding: '1.2rem 1.6rem' } }}>
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>{card.label}</Text>
                <div style={{ fontSize: 22, fontWeight: 650, color: card.color || '#246dff', lineHeight: 1.2 }}>
                  {card.value}
                </div>
                <Text type="secondary" style={{ fontSize: 11 }}>{card.sub}</Text>
              </Card>
            </Col>
          ))
        }
      </Row>

      {/* 趋势 + 状态分布 */}
      <Row gutter={12}>
        <Col xs={24} md={12}>
          <Card size="small" title="近 14 日运行趋势">
            {dailyLoading ? (
              <Flex justify="center" style={{ height: 150, paddingTop: 60 }}><Spin /></Flex>
            ) : dailyRuns.length === 0 ? (
              <Flex justify="center" align="center" style={{ height: 150, color: '#999' }}>暂无运行数据</Flex>
            ) : (
              <>
                <Flex align="flex-end" gap={4} style={{ height: 150, paddingTop: 20 }}>
                  {dailyRuns.map(d => (
                    <Tooltip key={d.date} title={`${d.date}: ${d.count} 次`}>
                      <div style={{
                        flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                      }}>
                        <div style={{
                          width: '100%', height: `${(d.count / maxVal) * 100}%`,
                          borderRadius: '4px 4px 0 0',
                          background: d.count > maxVal * 0.8 ? '#246dff' : '#246dff80',
                          minHeight: d.count > 0 ? 4 : 0,
                          transition: 'height .3s',
                        }} />
                        <Text type="secondary" style={{ fontSize: 10 }}>{d.date.slice(5)}</Text>
                      </div>
                    </Tooltip>
                  ))}
                </Flex>
                <Flex justify="space-between" style={{ marginTop: 8 }}>
                  <Text type="secondary" style={{ fontSize: 10 }}>{dailyRuns[0]?.date ?? ''}</Text>
                  <Text type="secondary" style={{ fontSize: 10 }}>{dailyRuns[dailyRuns.length - 1]?.date ?? ''}</Text>
                </Flex>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card size="small" title="运行状态分布">
            {statusData.length === 0 ? (
              <Flex justify="center" align="center" style={{ height: 150, color: '#999' }}>暂无运行数据</Flex>
            ) : (
              <div style={{ marginTop: 8 }}>
                {statusData.map(s => (
                  <div key={s.label} style={{ marginBottom: 12 }}>
                    <Flex align="center" gap={8} style={{ marginBottom: 4 }}>
                      <span style={{ width: 48, fontSize: 13, color: '#666' }}>{s.label}</span>
                      <Progress
                        percent={s.pct}
                        showInfo={false}
                        strokeColor={s.color}
                        size="small"
                        style={{ flex: 1, margin: 0 }}
                      />
                      <Text strong style={{ width: 32, textAlign: 'right', fontSize: 13 }}>{s.value}</Text>
                      <Text type="secondary" style={{ width: 48, textAlign: 'right', fontSize: 12 }}>{s.pct}%</Text>
                    </Flex>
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
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      {/* 页面头部 */}
      <Title level={4} style={{ fontWeight: 650, marginBottom: 4 }}>数据洞察</Title>
      <Paragraph type="secondary" style={{ marginBottom: '1.6rem' }}>
        追踪平台用量、变现和性能指标。
      </Paragraph>

      {/* Tabs */}
      <Tabs
        activeKey={activeTab}
        onChange={onTabChange}
        items={TABS_CONFIG.map(tab => ({
          key: tab.key,
          label: (
            <Space size={4}>
              {tab.icon}
              <span>{tab.label}</span>
            </Space>
          ),
          children: tab.key === '' ? (
            <OverviewContent />
          ) : (
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          ),
        }))}
      />
    </Card>
  );
}
