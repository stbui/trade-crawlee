/**
 * 状态徽章 — 6 态渲染, 基于 antd Badge 组件
 *
 * 用 antd 原生 Badge 的 status 语义替代自定义背景色块,
 * 与项目中其他 antd 组件保持统一视觉风格。
 */
import { Badge } from 'antd';
import type { BadgeProps } from 'antd';

interface StatusConf {
  status: BadgeProps['status']
  label: string
}

const STATUS_MAP: Record<string, StatusConf> = {
  succeeded: { status: 'success', label: '成功' },
  failed: { status: 'error',   label: '失败' },
  running: { status: 'processing', label: '运行中' },
  pending: { status: 'warning', label: '等待中' },
  aborted: { status: 'default', label: '已中止' },
  timeout: { status: 'error',   label: '超时' },
  timed_out: { status: 'error', label: '超时' },
  ready: { status: 'default', label: '就绪' },
  building: { status: 'processing', label: '构建中' },
};

export function getStatusConf(status: string): StatusConf {
  return STATUS_MAP[status.toLowerCase()] ?? { status: 'default', label: status };
}

/** 状态展示配置（含背景/前景色） */
export interface StatusDisplayConf {
  label: string
  bg: string
  fg: string
}

export const STATUS_DISPLAY: Record<string, StatusDisplayConf> = {
  succeeded: { label: '成功', bg: '#e6ffed', fg: '#22b455' },
  failed:    { label: '失败', bg: '#fff0f0', fg: '#e03c31' },
  running:   { label: '运行中', bg: '#e6f4ff', fg: '#246dff' },
  pending:   { label: '等待中', bg: '#f0f0f0', fg: '#999' },
  aborted:   { label: '已中止', bg: '#fffbe6', fg: '#d48806' },
  timeout:   { label: '超时', bg: '#fffbe6', fg: '#d48806' },
  ready:     { label: '就绪', bg: '#f0f0f0', fg: '#999' },
  building:  { label: '构建中', bg: '#e6f4ff', fg: '#246dff' },
  draft:     { label: '草稿', bg: '#f5f5f5', fg: '#999' },
  active:    { label: '启用', bg: '#e6ffed', fg: '#22b455' },
  paused:    { label: '停用', bg: '#fffbe6', fg: '#d48806' },
  deprecated: { label: '弃用', bg: '#fff0f0', fg: '#e03e3e' },
};

export function getStatusDisplay(status: string): StatusDisplayConf {
  return STATUS_DISPLAY[status.toLowerCase()] ?? { label: status, bg: '#f5f5f5', fg: '#999' };
}

/** 获取语意化后的 Badge 文本 */
export function getStatusLabel(status: string): string {
  return getStatusConf(status).label;
}

/**
 * 状态徽章组件
 *
 * 渲染为 彩色圆点 + 文本标签, 适合表格/列表等紧凑场景。
 * - succeeded → 绿色成功 ✓
 * - running   → 蓝色旋转 ⌛
 * - failed/timeout → 红色错误 ✗
 * - pending   → 黄色等待 ⚠
 * - aborted   → 灰色已中止 ●
 */
export function StatusBadgeIcon({ status }: { status: string }) {
  const conf = getStatusConf(status);
  return <Badge status={conf.status} text={conf.label} />;
}

export { STATUS_MAP };
