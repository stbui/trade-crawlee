import type { DatasetItem } from '@/types';

// ==================== 工具函数 ====================

/** 文件扩展名正则（常见可下载文件） */
const FILE_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z|tar\.gz|tgz|tar|gz|bz2|xz|csv|txt|json|xml|mp[34]|mov|avi|exe|dmg|apk|iso|bin)(\?|$)/i;

/** 判断值是否为可下载文件 URL */
export function isFileUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  return FILE_EXT_RE.test(v);
}

/** 判断值是否为图片 URL */
export function isImageUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  return /\.(jpg|jpeg|png|gif|webp|svg)(\?|$)/i.test(v) || v.includes('apifyusercontent.com');
}

/** 判断值是否为外部链接 */
export function isLinkUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  return /^https?:\/\//i.test(v) && !isImageUrl(v);
}

/** 判断值是否为 ISO 时间戳 */
export function isTimestamp(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v) || /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(v);
}

/** 判断值是否为布尔 */
export function isBoolVal(v: unknown): boolean {
  return typeof v === 'boolean';
}

/** 格式化数字（加千分位） */
export function fmtNum(n: number): string {
  return n.toLocaleString('en-US');
}

/** 格式化字节 */
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 计算字段覆盖率 */
export function calcCoverage(items: DatasetItem[], field: string): number {
  if (items.length === 0) return 0;
  const count = items.filter(it => {
    // v2 items 为裸对象（字段在顶层）；兼容旧 { data: 条目 } 嵌套
    const obj = it.data && typeof it.data === 'object' && !Array.isArray(it.data)
      ? (it.data as Record<string, unknown>)
      : (it as unknown as Record<string, unknown>);
    const v = obj[field];
    return v !== undefined && v !== null && v !== '';
  }).length;
  return Math.round((count / items.length) * 100);
}

/** 根据字段名前缀自动检测视图分组 */
export function detectViewGroups(fields: string[]): { key: string; label: string; emoji: string; prefix: string }[] {
  const groups: { key: string; label: string; emoji: string; prefix: string }[] = [];
  const seen = new Set<string>();

  for (const f of fields) {
    const dotIdx = f.indexOf('.');
    const underscoreIdx = f.indexOf('_');
    const sepIdx = dotIdx > -1 ? dotIdx : (underscoreIdx > -1 ? underscoreIdx : -1);
    if (sepIdx > 1) {
      const prefix = f.substring(0, sepIdx);
      if (!seen.has(prefix)) {
        seen.add(prefix);
        const label = prefix
          .replace(/Meta$/i, 's')
          .replace(/^([a-z])/, (_, c) => c.toUpperCase())
          .replace(/([A-Z])/g, ' $1')
          .trim();
        const emojiMap: Record<string, string> = { author: '🧑‍🎤', music: '🎶', video: '🎞️', post: '✉️' };
        const emoji = emojiMap[prefix.toLowerCase().replace('meta', '')] || '📋';
        groups.push({ key: prefix.toLowerCase().replace('meta', ''), label, emoji, prefix });
      }
    }
  }

  return groups;
}

/** 智能分页页码（官方 Apify 风格） */
export function buildPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const result: (number | 'ellipsis')[] = [];
  if (current <= 4) {
    for (let i = 1; i <= 5; i++) result.push(i);
    result.push('ellipsis', total);
  } else if (current >= total - 3) {
    result.push(1, 'ellipsis');
    for (let i = total - 4; i <= total; i++) result.push(i);
  } else {
    result.push(1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total);
  }
  return result;
}

import type { ReactNode } from 'react';

// ==================== Tab 常量 ====================

export interface TabDef { k: string; label: string; icon: ReactNode; badge?: number; disabled?: boolean }
