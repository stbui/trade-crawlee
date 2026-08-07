'use client';

/**
 * StatusChip — 统一状态/严重度徽章
 *
 * tone 走主题色类（bg-success-bg text-success 等）；
 * 动态 hex 颜色用 bg/color 内联 style。
 */
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

export type StatusTone = 'success' | 'failed' | 'running' | 'pending' | 'aborted' | 'neutral'

const TONE_CLASS: Record<StatusTone, string> = {
  success: 'bg-success-bg text-success',
  failed: 'bg-failed-bg text-failed',
  running: 'bg-running-bg text-running',
  pending: 'bg-pending-bg text-pending',
  aborted: 'bg-bg-muted text-muted',
  neutral: 'bg-chip text-muted',
};

/** 运行状态 → tone（大小写兼容，未识别回退 neutral） */
const TONE_BY_STATUS: Record<string, StatusTone> = {
  succeeded: 'success',
  failed: 'failed',
  running: 'running',
  pending: 'pending',
  aborted: 'aborted',
  timeout: 'failed',
};

export function toneFromStatus(status: string): StatusTone {
  return TONE_BY_STATUS[status.toLowerCase()] ?? 'neutral';
}

interface StatusChipProps {
  label: ReactNode
  tone?: StatusTone
  /** 动态 hex 背景（与 tone 互斥） */
  bg?: string
  /** 动态 hex 文字色 */
  color?: string
  className?: string
}

export function StatusChip({ label, tone = 'neutral', bg, color, className }: StatusChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-sm px-3 py-1 text-lg font-medium',
        tone && !bg && TONE_CLASS[tone],
        className,
      )}
      style={bg || color ? { background: bg, color } : undefined}
    >
      {label}
    </span>
  );
}
