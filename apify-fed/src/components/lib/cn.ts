/**
 * 条件 class 拼接工具 — Tailwind 迁移用
 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
