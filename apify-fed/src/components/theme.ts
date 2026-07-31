/**
 * Apify 共享主题 — 颜色、常量
 *
 * 亮/暗双套颜色，通过 getTheme(isDark) 读取（配合 useAppThemeColors hook）。
 */
export interface ThemeColors {
  bg: string
  bgMuted: string
  border: string
  text: string
  textMuted: string
  primary: string
  chipBg: string
  sep: string
  dangerText: string
}

export const THEME_LIGHT: ThemeColors = {
  bg: '#fff',
  bgMuted: '#f5f5f5',
  border: '#e6e8ea',
  text: '#171717',
  textMuted: '#999',
  primary: '#246dff',
  chipBg: '#f0f0f0',
  sep: '#e6e8ea',
  dangerText: '#e03c31',
};

export const THEME_DARK: ThemeColors = {
  bg: '#141414',
  bgMuted: '#1a1a1a',
  border: 'rgba(255, 255, 255, 0.12)',
  text: 'rgba(255, 255, 255, 0.85)',
  textMuted: 'rgba(255, 255, 255, 0.45)',
  primary: '#4d94ff',
  chipBg: 'rgba(255, 255, 255, 0.08)',
  sep: 'rgba(255, 255, 255, 0.12)',
  dangerText: '#ff6b6b',
};

export function getTheme(isDark: boolean): ThemeColors {
  return isDark ? THEME_DARK : THEME_LIGHT;
}

/** 表格统一配置 */
export const TABLE_DEFAULTS = {
  size: 'middle' as const,
  scroll: { x: 'max-content' as const },
} as const;

/** Actor 生命周期状态标签（actor-detail / actors-settings 共用） */
export const ACTOR_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  active: '启用',
  paused: '停用',
  deprecated: '弃用',
};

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
