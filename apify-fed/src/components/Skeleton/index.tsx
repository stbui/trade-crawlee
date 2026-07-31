'use client';

/**
 * 骨架屏组件 — 页面加载态
 *
 * 替代全屏 Spin：表格/卡片网格/指标卡/详情页各形态，
 * 基于 antd Skeleton active，外层白卡片容器。
 */
import { Skeleton } from 'antd';

import { CARD_WRAP } from '../lib/styles';

/* ── 表格骨架 ── */

export function TableSkeleton({ rows = 8, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className={CARD_WRAP}>
      <div className="border-b border-neutral-200 bg-neutral-100 px-6 py-4">
        <div className="flex gap-10">
          {Array.from({ length: columns }, (_, i) => (
            <div key={i} className="h-3 flex-1 rounded-sm bg-neutral-200" />
          ))}
        </div>
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-10 border-b border-neutral-100 px-6 py-4 last:border-b-0">
          {Array.from({ length: columns }, (_, j) => (
            <div key={j} className="h-3.5 flex-1 rounded-sm bg-neutral-100" style={{ opacity: 1 - (i % 3) * 0.15 }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ── 卡片网格骨架 ── */

export function CardGridSkeleton({ cards = 4, cols = 3 }: { cards?: number; cols?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="rounded-lg border border-neutral-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-4">
            <div className="size-10 rounded-lg bg-neutral-100" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-2/3 rounded-sm bg-neutral-100" />
              <div className="h-3 w-1/2 rounded-sm bg-neutral-100" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-3 w-full rounded-sm bg-neutral-100" />
            <div className="h-3 w-4/5 rounded-sm bg-neutral-100" />
          </div>
          <div className="mt-4 h-8 rounded-md bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}

/* ── 指标卡骨架 ── */

export function StatCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-5">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-lg border border-neutral-200 bg-white p-6">
          <div className="mb-3 h-3.5 w-1/2 rounded-sm bg-neutral-100" />
          <div className="mb-2 h-7 w-1/3 rounded-sm bg-neutral-100" />
          <div className="h-3 w-2/3 rounded-sm bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}

/* ── 详情/表单页骨架 ── */

export function DetailSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton active title={{ width: 240 }} paragraph={{ rows: 1, width: '60%' }} />
      <div className="rounded-lg border border-neutral-200 bg-white p-6">
        <Skeleton active title={false} paragraph={{ rows: 4 }} />
      </div>
      <div className="rounded-lg border border-neutral-200 bg-white p-6">
        <Skeleton active title={false} paragraph={{ rows: 3 }} />
      </div>
    </div>
  );
}

/* ── 列表骨架（消息/时间线等） ── */

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-lg border border-neutral-200 bg-white p-4">
          <div className="size-9 rounded-full bg-neutral-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/3 rounded-sm bg-neutral-100" />
            <div className="h-3 w-2/3 rounded-sm bg-neutral-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
