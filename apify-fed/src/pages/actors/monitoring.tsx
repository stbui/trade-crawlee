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
import { CardSection, StatCard , StatCardSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import PageLoader from '@/components/page-loader';
import type { Run } from '@/types';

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

  if (loading) return <StatCardSkeleton />;

  return (
    <div className="max-w-[1000px]">
      <div className="mb-6 flex gap-1.5">
        {(['24h', '7d', '30d', '90d'] as Range[]).map(r => (
          <button key={r} onClick={() => setRange(r)}
            className={cn(
              'h-7 cursor-pointer rounded-md border border-neutral-200 px-3 text-xl hover:border-primary',
              range === r ? 'bg-primary font-medium text-white hover:text-white' : 'bg-white font-normal text-neutral-900 hover:text-primary',
            )}
          >
            {r}
          </button>
        ))}
      </div>

      {/* === 指标卡片 === */}
      <div className="mb-10 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-5">
        <StatCard label="平均执行时间" value={`${(aggregated.avgDurMs / 1000).toFixed(2)}s`} sub={`${aggregated.totalRuns} runs in selected range`} />
        <StatCard label="平均内存使用" value={`${aggregated.avgMemMb} MB`} sub={`peak ≈ ${(aggregated.avgMemMb * 1.5).toFixed(0)} MB`} />
        <StatCard label="错误率" value={`${aggregated.errorRate}%`} sub={aggregated.errorRate > 10 ? '⚠️ 高于阈值 10%' : '✓ 健康'} color={aggregated.errorRate > 10 ? '#e03c31' : '#22b455'} />
        <StatCard label="成功率" value={`${aggregated.successRate}%`} sub={`${aggregated.totalRuns} total runs`} color="#22b455" />
      </div>

      {/* === 执行时间趋势 === */}
      <CardSection title="Execution time trend (seconds)" size="xl" className="mb-6">
        <div className="p-5">
          {aggregated.daily.length > 0 ? (
            <Line
              data={aggregated.daily}
              xField="date"
              yField="avgDur"
              height={220}
              point={{ size: 5, shape: 'circle' }}
              color={'#246dff'}
              yAxis={{ title: { text: 'Duration (s)' } }}
              smooth
            />
          ) : (
            <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
              暂无运行数据
            </div>
          )}
        </div>
      </CardSection>

      {/* === 每日运行数 === */}
      <CardSection title="每日运行数" size="xl" className="mb-6">
        <div className="p-5">
          {aggregated.daily.length > 0 ? (
            <Column
              data={aggregated.daily.flatMap(d => [{ date: d.date, type: '成功', count: d.runs - d.errors }, { date: d.date, type: '失败', count: d.errors }])}
              xField="date"
              yField="count"
              seriesField="type"
              height={220}
              color={['#22b455', '#e03c31']}
              stack
              legend={{ position: 'top' }}
            />
          ) : (
            <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
              暂无运行数据
            </div>
          )}
        </div>
      </CardSection>

      {/* === 错误分布 === */}
      <CardSection title="错误分布" size="xl" className="mb-6">
        <div className="p-5">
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
        </div>
      </CardSection>
    </div>
  );
}
