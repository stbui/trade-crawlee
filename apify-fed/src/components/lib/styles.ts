/**
 * 共享样式常量 — 高频重复的 Tailwind 类字符串
 *
 * 消除各页面的长类重复（按钮/表格/链接/卡片包装）。
 */

/** 主色链接 */
export const LINK_PRIMARY = 'link-primary cursor-pointer';

/** 白色圆角卡片包装 */
export const CARD_WRAP = 'card';

/** 白色圆角卡片（带 p-6 内边距） */
export const CARD_PADDED = 'card-padded';

/** 主色按钮（h-8 紧凑型，表单/列表页操作用） */
export const BTN_PRIMARY = 'inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-transparent bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover';

/** 表单容器最大宽度（设置页表单） */
export const FORM_MAX_W = 'max-w-[600px]';

/** 页面加载态容器 */
export const PAGE_LOADING = 'py-24 text-center';

/** 表格表头（常规） */
export const TABLE_TH = 'th';

/** 表格表头（高 73px，issues 用） */
export const TABLE_TH_LG =
  'sticky top-0 z-5 h-[73px] bg-bg-muted px-4 py-3 text-left font-normal text-muted first:pl-6 first:rounded-tl-xl last:pr-6 last:rounded-tr-xl text-right';

/** 表格单元格 */
export const TABLE_TD = 'td';

/** 表格单元格（弱化文字） */
export const TABLE_TD_MUTED = 'td-muted';

/** 大号表格单元格（issues 用，正文 14px 基准） */
export const TD_LG = 'px-4 py-4 align-middle text-sm text-body first:pl-6 last:pr-6';

/** 大号表格单元格（弱化文字） */
export const TD_LG_MUTED = 'px-4 py-4 align-middle text-sm text-muted first:pl-6 last:pr-6';
