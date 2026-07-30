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
import styled from 'styled-components';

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
          ? <Col span={24}><LoadingCenter><Spin /></LoadingCenter></Col>
          : statCards.map(card => (
            <Col xs={12} sm={12} md={6} key={card.label}>
              <Card size="small" styles={{ body: { padding: '1.2rem 1.6rem' } }}>
                <StatCardLabel>{card.label}</StatCardLabel>
                <StatCardValue style={{ color: card.color || '#246dff' }}>
                  {card.value}
                </StatCardValue>
                <StatCardSub>{card.sub}</StatCardSub>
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
              <FlexCenter150>暂无运行数据</FlexCenter150>
            ) : (
              <>
                <BarFlex>
                  {dailyRuns.map(d => (
                    <Tooltip key={d.date} title={`${d.date}: ${d.count} 次`}>
                      <BarColumn>
                        <BarInner style={{ height: `${(d.count / maxVal) * 100}%`, minHeight: d.count > 0 ? 4 : 0, background: d.count > maxVal * 0.8 ? '#246dff' : '#246dff80' }} />
                        <BarDate>{d.date.slice(5)}</BarDate>
                      </BarColumn>
                    </Tooltip>
                  ))}
                </BarFlex>
                <Flex justify="space-between" style={{ marginTop: 8 }}>
                  <BarDate>{dailyRuns[0]?.date ?? ''}</BarDate>
                  <BarDate>{dailyRuns[dailyRuns.length - 1]?.date ?? ''}</BarDate>
                </Flex>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card size="small" title="运行状态分布">
            {statusData.length === 0 ? (
              <FlexCenter150>暂无运行数据</FlexCenter150>
            ) : (
              <div style={{ marginTop: 8 }}>
                {statusData.map(s => (
                  <StatusDistBlock key={s.label}>
                    <StatusFlexRow>
                      <StatusLabel>{s.label}</StatusLabel>
                      <Progress
                        percent={s.pct}
                        showInfo={false}
                        strokeColor={s.color}
                        size="small"
                        style={{ flex: 1, margin: 0 }}
                      />
                      <StatusValue>{s.value}</StatusValue>
                      <StatusPct>{s.pct}%</StatusPct>
                    </StatusFlexRow>
                  </StatusDistBlock>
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

// ── Styled components ──
const StatCardLabel = styled.div`font-size:12px;display:block;margin-bottom:4px;color:#999;`;
const StatCardValue = styled.div`font-size:22px;font-weight:650;line-height:1.2;`;
const StatCardSub = styled.div`font-size:11px;color:#999;`;
const LoadingCenter = styled.div`text-align:center;padding:3rem 0;`;
const FlexCenter150 = styled.div`display:flex;justify-content:center;align-items:center;height:150px;`;
const StatusLabel = styled.span`width:48px;font-size:13px;color:#666;display:inline-block;`;
const StatusValue = styled.span`font-weight:600;width:32px;text-align:right;font-size:13px;display:inline-block;`;
const StatusPct = styled.span`width:48px;text-align:right;font-size:12px;color:#999;display:inline-block;`;
const FlexSpacer = styled.div`flex:1;`;
const BarFlex = styled.div`display:flex;align-items:flex-end;gap:4px;height:150px;padding-top:20px;`;
const BarColumn = styled.div`flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;`;
const BarInner = styled.div`width:100%;border-radius:4px 4px 0 0;transition:height .3s;`;
const BarDate = styled.span`font-size:10px;color:#999;`;
const StatusDistBlock = styled.div`margin-bottom:12px;`;
const StatusFlexRow = styled.div`display:flex;align-items:center;gap:8px;margin-bottom:4px;`;
