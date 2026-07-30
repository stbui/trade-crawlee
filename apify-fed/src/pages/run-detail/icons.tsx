'use client';

/**
 * Run Detail 图标集 — 专用图标 + 共享 StrokeIcon
 * 优先使用共享 ICONS，仅留 6 个专用图标保持内联
 */

import { THEME, StrokeIcon, ICONS } from '@/components';

// ==================== 颜色调色板（映射到共享 THEME） ====================
export const C = {
  bg: THEME.bg,
  bgMuted: THEME.bgMuted,
  border: THEME.border,
  text: THEME.text,
  textMuted: THEME.textMuted,
  primary: THEME.primary,
  successBg: THEME.successBg,
  successText: THEME.successText,
  chipBg: THEME.chipBg,
  sep: THEME.sep,
  hover: THEME.hover,
  dangerText: THEME.dangerText,
  warnText: THEME.warnText,
};

// ==================== 专用图标（无共享替代） ====================

/** 输出 Tab 图标 */
const SvgOutput = () => (<svg width="16" height="16" fill="none" viewBox="0 0 20 20"><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="M10.38 15.849H4.13a1.667 1.667 0 0 1-1.667-1.667L2.5 4.167A1.667 1.667 0 0 1 4.167 2.5H14.19a1.667 1.667 0 0 1 1.667 1.667v6.25M13.333 15.834h5M15.833 13.334l2.5 2.5-2.5 2.5M12.66 7h-7"/></svg>);
/** 日志 Tab 图标 */
const SvgLogI = () => (<svg width="16" height="16" fill="none" viewBox="0 0 20 20"><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.67" d="M2.5 5a1.667 1.667 0 0 1 1.667-1.666h11.666A1.666 1.666 0 0 1 17.5 5v10a1.667 1.667 0 0 1-1.667 1.667H4.167A1.667 1.667 0 0 1 2.5 15zM5.833 6.667h8.334M5.833 10h8.334M5.833 13.334h8.334"/></svg>);
/** 输入 Tab 图标 */
const SvgInputI = () => (<svg width="16" height="16" fill="none" viewBox="0 0 20 20"><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="M10.417 16h6.25a1.666 1.666 0 0 0 1.666-1.667V4.167A1.667 1.667 0 0 0 16.668 2.5H6.678a1.667 1.667 0 0 0-1.666 1.667v6.25M2.5 15.834h5M5 18.334l2.5-2.5-2.5-2.5M15 7H8"/></svg>);
/** 眼睛图标（Live View） */
const SvgEye = () => (<svg width="16" height="16" fill="none" viewBox="0 0 20 20"><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="M8.334 10a1.667 1.667 0 1 0 3.333 0 1.667 1.667 0 0 0-3.333 0"/><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="M9.724 14.995Q5.407 14.845 2.5 10q3-5 7.5-5t7.5 5M15.833 18.75a3.96 3.96 0 0 1 2.917-2.917 3.96 3.96 0 0 1-2.917-2.917 3.96 3.96 0 0 1-2.917 2.917 3.96 3.96 0 0 1 2.917 2.917"/></svg>);
/** 列选择图标 */
const SvgColumns = () => (<svg width="24" height="24" fill="none" viewBox="0 0 20 20"><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="M3.333 5A1.667 1.667 0 0 1 5 3.333h10A1.667 1.667 0 0 1 16.667 5v10A1.667 1.667 0 0 1 15 16.667H5A1.667 1.667 0 0 1 3.333 15zM3.333 7.5H10M10 12.5h6.667M10 3.333v13.334"/></svg>);
/** 旋转加载图标 */
const SvgSpinner = () => (<svg width="40" height="40" viewBox="0 0 50 50" style={{ animation: 'spin 1s linear infinite' }}><circle cx="25" cy="25" r="20" fill="none" stroke={C.border} strokeWidth="5" strokeLinecap="round" strokeDasharray="90 60"/></svg>);

// ==================== 共享 ICONS 映射 ====================
/** 使用共享 StrokeIcon，统一 size=16 */
export const SvgArrowL = () => <StrokeIcon d={ICONS.arrowLeft} />;
export const SvgArrowR = () => <StrokeIcon d={ICONS.arrowRight} />;
export const SvgCheck = () => <StrokeIcon d={ICONS.check} size={12} />;
export const SvgChevronD = () => <StrokeIcon d={ICONS.chevronDown} />;
export const SvgCross = () => <svg width="24" height="24" fill="none" viewBox="0 0 20 20" color={C.dangerText}><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667" d="M15 5 5 15M5 5l10 10"/></svg>;
export const SvgPlus = () => <StrokeIcon d={ICONS.plus} />;
export const SvgDots = () => <StrokeIcon d={ICONS.more} />;
export const SvgStorageI = () => <StrokeIcon d={ICONS.storage} />;
export const SvgIntegrate = () => <StrokeIcon d={ICONS.integrations} />;

// 保留定义供兼容
export { SvgOutput, SvgLogI, SvgInputI, SvgEye, SvgColumns, SvgSpinner };
