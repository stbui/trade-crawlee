'use client';

/**
 * StatCard — 统一指标卡（label + value + sub）
 *
 * 全站指标卡唯一形态，替代各页自建卡片结构（含 antd Statistic 变体）。
 */
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

interface StatCardProps {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  /** 数值颜色（默认主色） */
  color?: string
  /** 值字号档位 */
  size?: 'xl' | '2xl'
  className?: string
}

export function StatCard({ label, value, sub, color, size = 'xl', className }: StatCardProps) {
  return (
    <div className={cn('rounded-lg border border-neutral-200 bg-white p-6 transition-shadow duration-200 hover:shadow-[0_2px_12px_rgba(0,0,0,0.06)]', className)}>
      <div className="mb-3 text-lg text-neutral-500">{label}</div>
      <div
        className={cn('font-semibold leading-tight', size === 'xl' ? 'text-4xl' : 'text-2xl')}
        style={{ color: color || '#246dff' }}
      >
        {value}
      </div>
      {sub && <div className="mt-1 text-lg text-neutral-500">{sub}</div>}
    </div>
  );
}
