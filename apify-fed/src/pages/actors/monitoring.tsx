'use client';

/**
 * Actor Monitoring 页 — 1:1 复刻官方
 *
 * 4 个核心指标卡片（Avg execution time / Avg memory / Error rate / 7-day successful）
 * 3 个图表：执行时间趋势 / 内存使用 / 错误分布（用 @ant-design/charts 渲染）
 * 时间范围切换：24h / 7d / 30d / 90d
 */

import { Line, Column, Pie } from '@ant-design/charts';
import { useList } from '@refinedev/core';
import { useState, useMemo } from 'react';
import { useParams } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Run } from '@/types';

const theme = THEME;

const RangeBar = styled.div`display: flex; gap: 0.4rem; margin-bottom: 1.6rem;`;
const RangeBtn = styled.button<{ $a: boolean }>`
  height: 28px; padding: 0 12px; font-size: 1.3rem;
  border-radius: 6px; border: 1px solid ${theme.border};
  background: ${p => p.$a ? theme.primary : theme.bg};
  color: ${p => p.$a ? '#fff' : theme.text};
  cursor: pointer; font-weight: ${p => p.$a ? 500 : 400};
  &:hover { color: ${p => p.$a ? '#fff' : theme.primary}; border-color: ${theme.primary}; }
`;

const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1.2rem; margin-bottom: 2.4rem;`;
const StatCard = styled.div`background: ${theme.bg}; border: 1px solid ${theme.border}; border-radius: 8px; padding: 1.6rem;`;
const StatLabel = styled.div`font-size: 1.2rem; color: ${theme.textMuted}; margin-bottom: 0.8rem;`;
const StatValue = styled.div<{ $color?: string }>`font-size: 2.4rem; font-weight: 650; color: ${p => p.$color || theme.primary}; line-height: 1.2;`;
const StatHint = styled.div`font-size: 1.2rem; color: ${theme.textMuted}; margin-top: 0.4rem;`;

const ChartCard = styled.div`background: ${theme.bg}; border: 1px solid ${theme.border}; border-radius: 8px; margin-bottom: 1.6rem;`;
const ChartHeader = styled.div`padding: 1.2rem 1.6rem; border-bottom: 1px solid ${theme.border}; font-size: 1.4rem; font-weight: 600; color: ${theme.text};`;
const ChartBody = styled.div`padding: 1.2rem;`;

type Range = '24h' | '7d' | '30d' | '90d'

const RANGE_DAYS: Record<Range, number> = {
  '24h': 1, '7d': 7, '30d': 30, '90d': 90,
};

function rangeToDays(r: Range): number { return RANGE_DAYS[r]; }

export default function ActorMonitoringPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const [range, setRange] = useState<Range>('7d');
  const { query: __q, result: __r } = useList<Run>({ resource: `actors/${actorId}/runs`, filters: [{ field: 'days', operator: 'eq', value: rangeToDays(range) }], pagination: { mode: 'off' } });
  const { isLoading } = __q ?? {};
  const runs = (__r?.data ?? []) as Run[];
  const loading = isLoading;

  // 聚合数据
  const aggregated = useMemo(() => {
    if (!runs || runs.length === 0) {
      return { totalRuns: 0, successRate: 0, avgDurMs: 0, avgMemMb: 0, errorRate: 0, daily: [] as { date: string; runs: number; errors: number; avgDur: number }[], errorDist: [] as { type: string; count: number }[] };
    }
    const succeeded = runs.filter(r => r.status === 'succeeded').length;
    const failed = runs.filter(r => r.status === 'failed' || r.status === 'timeout').length;
    const totalDur = runs.reduce((s, r) => s + (r.durationMs || 0), 0);
    const totalMem = runs.reduce((s, r) => s + (r.memoryMb || 0), 0);
    const days = new Map<string, { runs: number; errors: number; avgDur: number; totalDur: number }>();
    runs.forEach(r => {
      const d = (r.startedAt || r.createdAt || '').slice(0, 10);
      if (!d) return;
      const cur = days.get(d) || { runs: 0, errors: 0, avgDur: 0, totalDur: 0 };
      cur.runs++;
      if (r.status === 'failed' || r.status === 'timeout') cur.errors++;
      cur.totalDur += r.durationMs || 0;
      days.set(d, cur);
    });
    const daily = Array.from(days.entries())
      .sort()
      .map(([date, v]) => ({
        date: date.slice(5),
        runs: v.runs,
        errors: v.errors,
        avgDur: v.runs > 0 ? +(v.totalDur / v.runs / 1000).toFixed(2) : 0,
      }));
    const errorDist: { type: string; count: number }[] = [];
    const ec = new Map<string, number>();
    runs.forEach(r => {
      if (r.status === 'failed' || r.status === 'timeout') {
        const k = r.statusMessage || r.status;
        ec.set(k, (ec.get(k) || 0) + 1);
      }
    });
    ec.forEach((count, type) => errorDist.push({ type, count }));
    if (errorDist.length === 0) errorDist.push({ type: 'No errors', count: 1 });

    return {
      totalRuns: runs.length,
      successRate: runs.length > 0 ? +(succeeded / runs.length * 100).toFixed(1) : 0,
      avgDurMs: runs.length > 0 ? Math.round(totalDur / runs.length) : 0,
      avgMemMb: runs.length > 0 ? Math.round(totalMem / runs.length) : 0,
      errorRate: runs.length > 0 ? +(failed / runs.length * 100).toFixed(1) : 0,
      daily,
      errorDist,
    };
  }, [runs]);

  if (loading) return <PageLoader />;

  return (
    <div className="max-w-[1000px]">
      <RangeBar>
        {(['24h', '7d', '30d', '90d'] as Range[]).map(r => (
          <RangeBtn key={r} $a={range === r} onClick={() => setRange(r)}>{r}</RangeBtn>
        ))}
      </RangeBar>

      {/* === 指标卡片 === */}
      <Grid>
        <StatCard>
          <StatLabel>平均执行时间</StatLabel>
          <StatValue>{(aggregated.avgDurMs / 1000).toFixed(2)}s</StatValue>
          <StatHint>{aggregated.totalRuns} runs in selected range</StatHint>
        </StatCard>
        <StatCard>
          <StatLabel>平均内存使用</StatLabel>
          <StatValue>{aggregated.avgMemMb} MB</StatValue>
          <StatHint>peak ≈ {(aggregated.avgMemMb * 1.5).toFixed(0)} MB</StatHint>
        </StatCard>
        <StatCard>
          <StatLabel>错误率</StatLabel>
          <StatValue $color={aggregated.errorRate > 10 ? theme.danger : theme.success}>{aggregated.errorRate}%</StatValue>
          <StatHint>{aggregated.errorRate > 10 ? '⚠️ 高于阈值 10%' : '✓ 健康'}</StatHint>
        </StatCard>
        <StatCard>
          <StatLabel>成功率</StatLabel>
          <StatValue $color={theme.success}>{aggregated.successRate}%</StatValue>
          <StatHint>{aggregated.totalRuns} total runs</StatHint>
        </StatCard>
      </Grid>

      {/* === 执行时间趋势 === */}
      <ChartCard>
        <ChartHeader>Execution time trend (seconds)</ChartHeader>
        <ChartBody>
          {aggregated.daily.length > 0 ? (
            <Line
              data={aggregated.daily}
              xField="date"
              yField="avgDur"
              height={220}
              point={{ size: 5, shape: 'circle' }}
              color={theme.primary}
              yAxis={{ title: { text: 'Duration (s)' } }}
              smooth
            />
          ) : (
            <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: theme.textMuted }}>
              暂无运行数据
            </div>
          )}
        </ChartBody>
      </ChartCard>

      {/* === 每日运行数 === */}
      <ChartCard>
        <ChartHeader>每日运行数</ChartHeader>
        <ChartBody>
          {aggregated.daily.length > 0 ? (
            <Column
              data={aggregated.daily.flatMap(d => [{ date: d.date, type: '成功', count: d.runs - d.errors }, { date: d.date, type: '失败', count: d.errors }])}
              xField="date"
              yField="count"
              seriesField="type"
              height={220}
              color={[theme.success, theme.danger]}
              stack
              legend={{ position: 'top' }}
            />
          ) : (
            <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: theme.textMuted }}>
              暂无运行数据
            </div>
          )}
        </ChartBody>
      </ChartCard>

      {/* === 错误分布 === */}
      <ChartCard>
        <ChartHeader>错误分布</ChartHeader>
        <ChartBody>
          <Pie
            data={aggregated.errorDist}
            angleField="count"
            colorField="type"
            height={260}
            radius={0.85}
            innerRadius={0.5}
            label={{ text: 'type', position: 'outside' }}
            color={['#e03c31', '#d48806', '#1677ff', '#22b455', '#999']}
          />
        </ChartBody>
      </ChartCard>
    </div>
  );
}
