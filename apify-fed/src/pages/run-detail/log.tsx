'use client';

import { SearchOutlined, CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import { Typography, Empty, Input, Button, Space, Flex, Switch, Tag, Tooltip } from 'antd';
import { memo, useMemo, useState, useCallback, useEffect, type ReactNode, type RefObject } from 'react';

import type { LogEntry } from './hooks';

const { Text } = Typography;

interface LogTabProps {
  liveLogs: LogEntry[]
  logStatus: string
  logRef: RefObject<HTMLDivElement | null>
  truncated: boolean
}

// ── 常量 ──

/** 运行终态（日志已结束） */
const TERMINAL_STATUSES = ['succeeded', 'failed', 'aborted', 'timeout'] as const;

/** 底部状态标签配置 */
const STATUS_CFG: Record<string, { label: string; color: string }> = {
  succeeded: { label: '运行成功', color: 'success' },
  failed: { label: '运行失败', color: 'error' },
  aborted: { label: '已中止', color: 'warning' },
  timeout: { label: '超时', color: 'error' },
  running: { label: '运行中', color: 'processing' },
};

/** 级别筛选标签（计数在渲染时补充） */
const LEVEL_TAGS = [
  { key: null as string | null, label: '全部', color: 'default' },
  { key: 'error', label: 'ERR', color: 'error' },
  { key: 'warn', label: 'WRN', color: 'warning' },
  { key: 'info', label: 'INF', color: 'default' },
  { key: 'debug', label: 'DBG', color: 'default' },
] as const;

/** 级别徽章文字（颜色/背景走 globals.css 设计 token：failed/pending/body/muted） */
const LEVEL_LABELS: Record<string, string> = { error: 'ERR', warn: 'WRN', info: 'INF', debug: 'DBG' };

// ── 单元格类名（Tailwind + 全局设计 token；列宽统一，表头与数据行共享） ──

/** 单元格基类 */
const CELL_BASE = 'shrink-0 pl-2';
/** 行号列 */
const CELL_LINE = `${CELL_BASE} w-[48px] select-none border-r border-line pr-2 text-right text-[12px] text-subtle`;
/** 时间列 */
const CELL_TIME = `${CELL_BASE} w-[180px] text-[12px] text-muted`;
/** 类型列（数据行：级别徽章；行需带 group，背景按 data-level 切换） */
const CELL_TYPE = `${CELL_BASE} my-[3px] w-[52px] self-center rounded-sm bg-bg-muted py-px pr-1 text-[11px] font-bold leading-[15px] tracking-wide group-data-[level=error]:bg-failed-bg group-data-[level=warn]:bg-pending-bg`;
/** 类型列（表头：无徽章背景） */
const CELL_TYPE_HEADER = `${CELL_BASE} w-[52px] text-[11px] font-bold tracking-wide`;
/** 消息列 */
const CELL_MSG = 'min-w-0 flex-1 whitespace-pre-wrap break-words px-2';

// ── 搜索高亮 ──

function HighlightText({ text, keyword }: { text: string; keyword: string }): ReactNode {
  if (!keyword) return <>{text}</>;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === keyword.toLowerCase()
          ? <mark key={i} className="bg-[#fedd49] text-[#1f2328] px-1 rounded-sm font-semibold">{part}</mark>
          : <span key={i}>{part}</span>,
      )}
    </>
  );
}

// ── 日志行 ──

const LogRow = memo(function LogRow({ entry, search }: { entry: LogEntry; search: string }) {
  return (
    <div
      className={[
        // 行基础：flex 布局 + 分隔线 + 主文字色
        'group relative flex min-h-[22px] items-stretch border-b border-line pl-2 text-[13px] leading-[22px] text-body',
        // 级别文字色（设计 token：failed=错误 / pending=警告 / muted=调试）
        'data-[level=error]:text-failed data-[level=warn]:text-pending data-[level=debug]:text-muted',
        'transition-colors duration-100',
        // 左侧级别指示条（伪元素，仅 error/warn 着色）
        'before:absolute before:bottom-px before:left-0 before:top-px before:w-[3px] before:rounded-sm before:bg-line before:opacity-70',
        'data-[level=info]:before:opacity-0 data-[level=error]:before:bg-failed data-[level=warn]:before:bg-pending',
        // 行背景：hover 高亮；error/warn 语义底色
        'hover:bg-hover',
        'data-[level=error]:bg-failed-bg data-[level=warn]:bg-pending-bg',
      ].join(' ')}
      data-level={entry.level}
    >
      {/* 行号区（原始行号，筛选后仍对应原位置） */}
      <span className={CELL_LINE}>{entry.line}</span>

      {/* 时间 */}
      <span className={CELL_TIME}>{entry.ts}</span>

      {/* 类型 */}
      <span className={CELL_TYPE}>{LEVEL_LABELS[entry.level] ?? 'INF'}</span>

      {/* 消息 */}
      <span className={CELL_MSG}>
        <HighlightText text={entry.msg} keyword={search} />
      </span>
    </div>
  );
});

// ── 主组件 ──

export function Log({ liveLogs, logStatus, logRef, truncated }: LogTabProps) {
  const [search, setSearch] = useState('');
  const [showOnly, setShowOnly] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const isTerminal = TERMINAL_STATUSES.includes(logStatus as (typeof TERMINAL_STATUSES)[number]);

  const filtered = useMemo(() => {
    let items = liveLogs;
    if (showOnly) items = items.filter(l => l.level === showOnly);
    if (search) items = items.filter(l => l.msg.toLowerCase().includes(search.toLowerCase()));
    return items;
  }, [liveLogs, showOnly, search]);

  /** 各级别计数（单次遍历） */
  const counts = useMemo(() => {
    const c: Record<string, number> = { info: 0, warn: 0, error: 0, debug: 0 };
    for (const l of liveLogs) { const k = l.level; if (k in c) c[k]++; }
    return c;
  }, [liveLogs]);

  /** 日志导出文本（复制/下载共用） */
  const formatLogText = useCallback((logs: LogEntry[]) =>
    logs.map(l => `[${l.ts}] [${l.level.toUpperCase()}] ${l.msg}`).join('\n'), []);

  const handleCopyAll = useCallback(() => {
    navigator.clipboard?.writeText(formatLogText(liveLogs));
  }, [liveLogs, formatLogText]);

  const handleExport = useCallback(() => {
    const blob = new Blob([formatLogText(liveLogs)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `run-log-${Date.now()}.txt`;
    a.click(); URL.revokeObjectURL(a.href);
  }, [liveLogs, formatLogText]);

  // 平滑自动滚动
  useEffect(() => {
    if (autoScroll && logRef.current) {
      const el = logRef.current;
      const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      if (isNearBottom || filtered.length <= 1) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }
    }
  }, [filtered.length, autoScroll, logRef]);

  // 滚动时检测用户是否手动滚回顶部 → 暂停自动滚动
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    const handleScroll = () => {
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      if (!nearBottom && autoScroll) setAutoScroll(false);
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [autoScroll, logRef]);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* 工具栏 */}
      <Flex wrap gap={6} align="center" justify="space-between" className="mb-2 shrink-0">
        <Space size={6} wrap>
          <Input
            placeholder="搜索日志..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={e => setSearch(e.target.value)}
            allowClear
            className="w-[200px]"
            size="small"
            variant="filled"
          />
          <Space size={3} wrap>
            {LEVEL_TAGS.map(t => {
              const count = t.key ? (counts[t.key] ?? 0) : liveLogs.length;
              return (
                <Tag
                  key={t.key || 'all'}
                  color={showOnly === t.key ? (t.color !== 'default' ? t.color : 'blue') : 'default'}
                  variant={showOnly === t.key ? 'filled' : 'outlined'}
                  className="cursor-pointer m-0 text-xs leading-[20px] px-2"
                  onClick={() => setShowOnly(showOnly === t.key ? null : t.key)}
                >
                  {t.label}{count > 0 ? ` ${count}` : ''}
                </Tag>
              );
            })}
          </Space>
        </Space>
        <Space size="small">
          <Tooltip title="自动滚动">
            <Switch
              size="small"
              checked={autoScroll}
              onChange={v => { setAutoScroll(v); if (v && logRef.current) logRef.current.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }); }}
              checkedChildren="滚动"
              unCheckedChildren="锁定"
            />
          </Tooltip>
          <Tooltip title="复制全部">
            <Button size="small" icon={<CopyOutlined />} onClick={handleCopyAll} disabled={liveLogs.length === 0} type="text" />
          </Tooltip>
          <Tooltip title="导出文件">
            <Button size="small" icon={<DownloadOutlined />} onClick={handleExport} disabled={liveLogs.length === 0} type="text" />
          </Tooltip>
        </Space>
      </Flex>

      {/* 日志容器（纯 Tailwind + 全局设计 token：surface/line/hover/bg-muted 等） */}
      <div
        ref={logRef}
        className="log-scrollbar relative min-h-[400px] flex-1 overflow-y-auto rounded-md border border-line bg-surface font-mono text-[13px]"
      >
        {/* 表头 */}
        <div className="sticky top-0 z-[1] flex select-none items-center border-b border-line bg-bg-muted pl-2 text-[12px] font-medium leading-[26px] text-muted">
          <span className={CELL_LINE}>行</span>
          <span className={CELL_TIME}>时间</span>
          <span className={CELL_TYPE_HEADER}>类型</span>
          <span className={CELL_MSG}>日志信息</span>
        </div>

        {/* 内容 */}
        {filtered.length === 0 ? (
          <div className="py-24 text-center">
            {search || showOnly ? (
              <Empty description="无匹配日志" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : isTerminal ? (
              <Empty description="运行已结束，无日志输出" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <Text type="secondary" className="text-sm">⏳ 正在连接日志流…</Text>
            )}
          </div>
        ) : (
          filtered.map(entry => (
            <LogRow key={entry.line} entry={entry} search={search} />
          ))
        )}
      </div>

      {/* 底部状态 */}
      <Flex justify="space-between" align="center" className="mt-2 shrink-0">
        <Space size={12}>
          <Text type="secondary" className="text-xs">
            {liveLogs.length > 0 ? `${liveLogs.length} 条日志` : ''}
            {truncated && '（仅显示最近 500 条）'}
            {search && filtered.length !== liveLogs.length && `（筛选 ${filtered.length} 条）`}
          </Text>
          {logStatus && STATUS_CFG[logStatus] && (
            <Tag color={STATUS_CFG[logStatus].color}>{STATUS_CFG[logStatus].label}</Tag>
          )}
        </Space>
      </Flex>
    </div>
  );
}
