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
import { ContentContainer, EmptyState, StatCard } from '@/components';
import PageLoader from '@/components/page-loader';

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

export default function ActorStatisticsPage() {
  return (
    <ContentContainer>
      <div className="mb-10 grid grid-cols-4 gap-6 max-[900px]:grid-cols-2">
        <StatCard label="总运行数" value={0} color="#171717" />
        <StatCard label="成功率" value="0%" color="#171717" />
        <StatCard label="平均耗时" value="-" color="#171717" />
        <StatCard label="计算单元" value={0} color="#171717" />
      </div>
      <EmptyState className="col-span-full">统计数据开发中</EmptyState>
    </ContentContainer>
  );
}
