/**
 * Apify 共享主题 — 颜色、常量
 */
export const THEME = {
  bg: '#fff',
  bgMuted: '#f5f5f5',
  border: '#e6e8ea',
  text: '#171717',
  textMuted: '#999',
  textSubtle: '#bbb',
  primary: '#246dff',
  primaryHover: '#1a5ae0',
  successBg: '#e6ffed',
  successText: '#22b455',
  failedBg: '#fff0f0',
  failedText: '#e03e3e',
  runningBg: '#e6f4ff',
  runningText: '#246dff',
  pendingBg: '#fffbe6',
  pendingText: '#d48806',
  abortedBg: '#f5f5f5',
  abortedText: '#999',
  chipBg: '#f0f0f0',
  sep: '#e6e8ea',
  hover: '#f9f9fb',
  starColor: '#ffc53d',
  dangerText: '#e03c31',
  infoBg: '#e6f4ff',
  infoText: '#246dff',
  dangerBg: '#fff0f0',
  warnBg: '#fffbe6',
  warnText: '#d48806',
  danger: '#e03c31',
  warn: '#d48806',
  info: '#246dff',
  success: '#22b455',
} as const;

/** 表格统一配置 */
export const TABLE_DEFAULTS = {
  size: 'middle' as const,
  scroll: { x: 'max-content' as const },
} as const;

export const PAGE_SIZES = [10, 20, 50, 100] as const;

export function pageRange(current: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: number[] = [1];
  if (current > 3) pages.push(-1);
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) pages.push(i);
  if (current < total - 2) pages.push(-1);
  pages.push(total);
  return pages;
}
