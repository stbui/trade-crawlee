'use client';

/**
 * Actor Statistics 页 — 对标 Apify Actor Statistics tab
 *
 * 4 个核心指标卡片：总运行 / 成功率 / 平均耗时 / 计算单元
 * 3 个图表：运行趋势 / 状态分布 / 日运行量
 */

import { Line, Pie, Column } from '@ant-design/charts';
import { useState, useEffect } from 'react';
import { useParams } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';

/* ── 样式 ── */
const Page = styled.div`padding: 2.4rem;`;
const Grid4 = styled.div`display: grid; grid-template-columns: repeat(4, 1fr); gap: 1.6rem; margin-bottom: 2.4rem; @media(max-width: 900px) { grid-template-columns: repeat(2, 1fr); }`;
const Card = styled.div`background: ${THEME.bg}; border: 1px solid ${THEME.border}; border-radius: 8px; padding: 1.6rem;`;
const CardNum = styled.div`font-size: 2.4rem; font-weight: 700; color: ${THEME.text}; margin-top: 0.4rem;`;
const CardLabel = styled.div`font-size: 1.2rem; color: ${THEME.textMuted};`;
const ChartCard = styled(Card)`grid-column: span 2; min-height: 300px;`;
const Empty = styled.div`grid-column: 1/-1; text-align: center; padding: 4rem; color: ${THEME.textMuted};`;

interface ActorStats {
  summary: {
    totalRuns: number
    successRate: number
    avgDurationMs: number
    avgMemoryMb: number
    totalComputeUnits: number
    totalItems: number
  }
  dailyTrend: Array<{ date: string; count: number }>
  statusDistribution: Array<{ status: string; count: number; label: string }>
}

const theme = THEME;

export default function ActorStatisticsPage() {
  return (
    <Page>
      <Grid4>
        <Card>
          <CardLabel>总运行数</CardLabel>
          <CardNum>0</CardNum>
        </Card>
        <Card>
          <CardLabel>成功率</CardLabel>
          <CardNum>0%</CardNum>
        </Card>
        <Card>
          <CardLabel>平均耗时</CardLabel>
          <CardNum>-</CardNum>
        </Card>
        <Card>
          <CardLabel>计算单元</CardLabel>
          <CardNum>0</CardNum>
        </Card>
      </Grid4>
      <Empty>统计数据开发中</Empty>
    </Page>
  );
}
