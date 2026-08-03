/**
 * Schedules 共享工具 — cron 说明 / 时间格式化 / 动作摘要
 * 供 list.tsx / detail.tsx / form-common.tsx 复用。
 */

import dayjs from 'dayjs';

import type { ScheduleAction } from '@/types';

/** Cron 表达式 → 中文说明 */
export function explainCron(cron: string): string {
  if (!cron) return '';
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return cron;
  const [m, h, dom, , dow] = parts;
  const desc: string[] = [];
  if (m === '*') desc.push('每分钟');
  else if (m.startsWith('*/')) desc.push(`每 ${m.slice(2)} 分钟`);
  else desc.push(`第 ${m} 分钟`);
  if (h === '*') desc.push('每小时');
  else if (h.startsWith('*/')) desc.push(`每 ${h.slice(2)} 小时`);
  else desc.push(`${h} 点`);
  if (dom === '*' && dow === '*') desc.push('每天');
  else if (dow !== '*') desc.push(`周${dow}`);
  else if (dom !== '*') desc.push(`${dom} 号`);
  return desc.join('，') || cron;
}

/** 时间格式化（空值显示 —） */
export function fmtTime(t: string): string {
  if (!t) return '—';
  return dayjs(t).format('YYYY-MM-DD HH:mm');
}

/** Action 摘要文本（列表列用） */
export function actionSummary(actions: ScheduleAction[]): string {
  if (!actions || actions.length === 0) return '—';
  const actors = actions.filter(a => a.type === 'RUN_ACTOR').length;
  const tasks = actions.filter(a => a.type === 'RUN_ACTOR_TASK').length;
  const parts: string[] = [];
  if (actors > 0) parts.push(`${actors} 个 Actor`);
  if (tasks > 0) parts.push(`${tasks} 个 Task`);
  return parts.join(' + ') || `${actions.length} 个动作`;
}
