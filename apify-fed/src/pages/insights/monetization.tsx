'use client';

/**
 * Insights > Monetization 子页 — 1:1 复刻官方
 * 收益统计 + 收入趋势 + 付费用户数据
 */

import { CardSection, ContentContainer, EmptyState, StatCard } from '@/components';

// TODO: 接入真实 Monetization API

export default function MonetizationPage(){
  return <ContentContainer>
    <div className="mb-10 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-5">
      <StatCard label="总收入" value="—" />
      <StatCard label="月收入" value="—" />
      <StatCard label="付费执行器" value="—" />
      <StatCard label="活跃订阅者" value="—" />
    </div>

    <div className="mb-10 grid grid-cols-2 gap-6 max-[800px]:grid-cols-1">
      <CardSection title="收入趋势">
        <div className="p-6"><div className="flex min-h-[220px] items-center justify-center rounded-md bg-neutral-100 text-xl text-neutral-500">📈 Integrate @ant-design/charts with revenue data</div></div>
      </CardSection>
      <CardSection title="收入排行">
        <div className="p-6"><div className="flex min-h-[220px] items-center justify-center rounded-md bg-neutral-100 text-xl text-neutral-500">🏆 Integrate @ant-design/charts with earning data</div></div>
      </CardSection>
    </div>

    <h2 className="m-0 mb-6 text-3xl font-semibold text-neutral-900">最近交易</h2>
    <EmptyState>暂无交易记录</EmptyState>
  </ContentContainer>;
}
