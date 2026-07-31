/**
 * 共享样式常量 — 高频重复的 Tailwind 类字符串
 *
 * 消除各页面的长类重复（按钮/表格/链接/卡片包装）。
 */

/** 幽灵图标按钮（无边框，hover 底色） */
export const BTN_GHOST =
  'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-3 font-sans text-2xl font-medium text-neutral-900 hover:bg-chip disabled:cursor-default disabled:bg-transparent disabled:text-neutral-300';

/** 次要按钮（浅灰底 + 边框） */
export const BTN_SECONDARY =
  'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-neutral-200 bg-neutral-100 px-3 font-sans text-2xl font-medium text-neutral-900 hover:bg-neutral-200';

/** 主色按钮 */
export const BTN_PRIMARY =
  'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent bg-primary px-3 font-sans text-2xl font-medium text-white hover:bg-primary-hover';

/** 主色链接 */
export const LINK_PRIMARY =
  'cursor-pointer text-primary! no-underline! hover:text-primary-hover!';

/** 白色圆角卡片包装 */
export const CARD_WRAP = 'overflow-hidden rounded-lg border border-neutral-200 bg-white';

/** 表格表头（常规） */
export const TABLE_TH =
  'bg-neutral-100 px-3 py-3.5 text-left font-normal text-neutral-500 first:pl-6 first:rounded-tl-lg last:pr-6 last:rounded-tr-lg';

/** 表格表头（高 73px，issues 用） */
export const TABLE_TH_LG =
  'sticky top-0 z-5 h-[73px] bg-neutral-100 px-3.5 py-3 text-left font-normal text-neutral-500 first:pl-6 first:rounded-tl-xl last:pr-6 last:rounded-tr-xl r:text-right';

/** 表格单元格 */
export const TABLE_TD = 'border-b border-neutral-200 px-3 py-3.5 first:pl-6 last:pr-6';

/** 表格单元格（弱化文字） */
export const TABLE_TD_MUTED = 'border-b border-neutral-200 px-3 py-3.5 text-neutral-500 first:pl-6 last:pr-6';

/** 大号表格单元格（issues 用，text-xl 对齐） */
export const TD_LG = 'px-3.5 py-3.5 align-middle text-xl text-neutral-900 first:pl-6 last:pr-6';

/** 大号表格单元格（弱化文字） */
export const TD_LG_MUTED = 'px-3.5 py-3.5 align-middle text-xl text-neutral-500 first:pl-6 last:pr-6';
