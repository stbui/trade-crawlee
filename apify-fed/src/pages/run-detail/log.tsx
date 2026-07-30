'use client';

import { SearchOutlined, CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import { Typography, Empty, Input, Button, Space, Flex, Switch, Tag, Tooltip, theme } from 'antd';
import { memo, useMemo, useState, useCallback, useEffect, type ReactNode } from 'react';

import type { LogEntry } from './hooks';

const { Text } = Typography;
const { useToken } = theme;

interface LogTabProps {
  liveLogs: LogEntry[]
  logStatus: string
  logRef: React.RefObject<HTMLDivElement | null>
}

// ── 常量 ──

/** 列宽（px）*/
const COL = { lineNum: 48, time: 180, type: 52 } as const;

/** 日志级别配置 */
const LEVEL_CFG = {
  error: { text: '#cf222e', bg: '#fff0f0', label: 'ERR', border: '#ffc2c2' },
  warn:  { text: '#9a6700', bg: '#fff8c5', label: 'WRN', border: '#ffe082' },
  info:  { text: '#1f2328', bg: '#f6f8fa', label: 'INF', border: '#d0d7de' },
  debug: { text: '#656d76', bg: '#f6f8fa', label: 'DBG', border: '#d0d7de' },
} as const;

/** 深色主题下的级别配置 */
const LEVEL_CFG_DARK = {
  error: { text: '#ff6b6b', bg: 'rgba(207,46,46,0.15)', label: 'ERR', border: 'rgba(207,46,46,0.3)' },
  warn:  { text: '#eac54f', bg: 'rgba(234,197,79,0.12)', label: 'WRN', border: 'rgba(234,197,79,0.3)' },
  info:  { text: '#e6edf3', bg: 'transparent',            label: 'INF', border: 'transparent' },
  debug: { text: '#848d97', bg: 'transparent',            label: 'DBG', border: 'transparent' },
} as const;

// ── 搜索高亮 ──

function HighlightText({ text, keyword }: { text: string; keyword: string }): ReactNode {
  if (!keyword) return <>{text}</>;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === keyword.toLowerCase()
          ? <mark key={i} style={{
              background: '#fedd49', color: '#1f2328',
              padding: '1px 3px', borderRadius: 3, fontWeight: 600,
            }}>{part}</mark>
          : <>{part}</>,
      )}
    </>
  );
}

// ── 日志行 ──

const LogRow = memo(function LogRow({ entry, index, search, isDark }: {
  entry: LogEntry; index: number; search: string; isDark: boolean
}) {
  const lv = LEVEL_CFG[entry.level as keyof typeof LEVEL_CFG] || LEVEL_CFG.info;
  const lvDark = LEVEL_CFG_DARK[entry.level as keyof typeof LEVEL_CFG_DARK] || LEVEL_CFG_DARK.info;
  const cfg = isDark ? lvDark : lv;

  return (
    <Flex
      align="stretch"
      className="log-row"
      data-level={entry.level}
      style={{
        padding: '0 0 0 8px',
        minHeight: 22,
        lineHeight: '22px',
        fontSize: 13,
        fontFamily: "'SF Mono','IBM Plex Mono','Fira Code',Consolas,monospace",
        borderBottom: '1px solid var(--log-border)',
        position: 'relative',
      }}
    >
      {/* 左侧彩色指示条 */}
      <span style={{
        position: 'absolute', left: 0, top: 1, bottom: 1, width: 3,
        background: cfg.border, borderRadius: 2, opacity: entry.level === 'info' ? 0 : 0.7,
      }} />

      {/* 行号区 */}
      <span style={{
        width: COL.lineNum, flexShrink: 0,
        textAlign: 'right', paddingRight: 10,
        color: 'var(--log-line-num)', fontSize: 12, userSelect: 'none',
        borderRight: '1px solid var(--log-border)',
      }}>
        {index + 1}
      </span>

      {/* 时间 */}
      <span style={{
        width: COL.time, flexShrink: 0, paddingLeft: 10,
        color: 'var(--log-time)', fontSize: 12,
      }}>
        {entry.ts}
      </span>

      {/* 类型 */}
      <span style={{
        width: COL.type, flexShrink: 0, paddingLeft: 10,
        fontSize: 11, fontWeight: 700, letterSpacing: '0.3px',
        color: cfg.text,
      }}>
        {cfg.label}
      </span>

      {/* 消息 */}
      <span style={{
        flex: 1, color: cfg.text, paddingLeft: 10, paddingRight: 12,
        whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      }}>
        <HighlightText text={entry.msg} keyword={search} />
      </span>
    </Flex>
  );
});

// ── 主组件 ──

export function Log({ liveLogs, logStatus, logRef }: LogTabProps) {
  const { token } = useToken();
  const isDark = token.colorBgContainer === '#141414';
  const [search, setSearch] = useState('');
  const [showOnly, setShowOnly] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const isTerminal = ['succeeded', 'failed', 'aborted', 'timeout'].includes(logStatus);

  const STATUS_CFG: Record<string, { label: string; color: string }> = {
    succeeded: { label: '运行成功', color: 'success' },
    failed:    { label: '运行失败', color: 'error' },
    aborted:   { label: '已中止',   color: 'warning' },
    timeout:   { label: '超时',     color: 'error' },
    running:   { label: '运行中',   color: 'processing' },
  };

  const filtered = useMemo(() => {
    let items = liveLogs;
    if (showOnly) items = items.filter(l => l.level === showOnly);
    if (search) items = items.filter(l => l.msg.toLowerCase().includes(search.toLowerCase()));
    return items;
  }, [liveLogs, showOnly, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { info: 0, warn: 0, error: 0, debug: 0 };
    for (const l of liveLogs) { const k = l.level; if (k in c) c[k]++; }
    return c;
  }, [liveLogs]);

  const handleCopyAll = useCallback(() => {
    const text = liveLogs.map(l => `[${l.ts}] [${l.level.toUpperCase()}] ${l.msg}`).join('\n');
    navigator.clipboard?.writeText(text);
  }, [liveLogs]);

  const handleExport = useCallback(() => {
    const text = liveLogs.map(l => `[${l.ts}] [${l.level.toUpperCase()}] ${l.msg}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `run-log-${Date.now()}.txt`;
    a.click(); URL.revokeObjectURL(a.href);
  }, [liveLogs]);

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

  const levelTags = [
    { key: null,   label: '全部', count: liveLogs.length, color: 'default' },
    { key: 'error', label: 'ERR', count: counts.error,    color: 'error' },
    { key: 'warn',  label: 'WRN', count: counts.warn,     color: 'warning' },
    { key: 'info',  label: 'INF', count: counts.info,     color: 'default' },
    { key: 'debug', label: 'DBG', count: counts.debug,    color: 'default' },
  ] as const;

  const borderColor = token.colorBorder;
  const borderSecondary = token.colorBorderSecondary;
  const fillAlter = token.colorFillAlter;
  const fillSecondary = token.colorFillSecondary;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* 工具栏 */}
      <Flex wrap gap={6} align="center" justify="space-between" style={{ marginBottom: 8, flexShrink: 0 }}>
        <Space size={6} wrap>
          <Input
            placeholder="搜索日志..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={e => setSearch(e.target.value)}
            allowClear
            style={{ width: 200 }}
            size="small"
            variant="borderless"
          />
          <Space size={3} wrap>
            {levelTags.map(t => (
              <Tag
                key={t.key || 'all'}
                color={showOnly === t.key ? (t.color !== 'default' ? t.color : 'blue') : 'default'}
                style={{ cursor: 'pointer', margin: 0, fontSize: 12, lineHeight: '20px', paddingInline: 8 }}
                onClick={() => setShowOnly(showOnly === t.key ? null : t.key)}
                bordered={showOnly === t.key}
              >
                {t.label}{t.count > 0 ? ` ${t.count}` : ''}
              </Tag>
            ))}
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

      {/* 日志容器 */}
      <div
        ref={logRef}
        className="log-container"
        style={{
          background: token.colorBgContainer,
          border: `1px solid ${borderColor}`,
          borderRadius: 6,
          minHeight: 400,
          flex: 1,
          overflowY: 'auto',
          fontSize: 13,
          fontFamily: "'SF Mono','IBM Plex Mono','Fira Code',Consolas,monospace",
          position: 'relative',
        }}
      >
        {/* 表头 */}
        <Flex style={{
          padding: '0 0 0 8px', lineHeight: '26px',
          background: fillAlter, borderBottom: `1px solid ${borderColor}`,
          fontSize: 12, fontWeight: 500, color: token.colorTextTertiary, userSelect: 'none',
          position: 'sticky', top: 0, zIndex: 1,
        }}>
          <span style={{ width: COL.lineNum, textAlign: 'right', paddingRight: 10, borderRight: `1px solid ${borderColor}` }}>行</span>
          <span style={{ width: COL.time, paddingLeft: 10 }}>时间</span>
          <span style={{ width: COL.type, paddingLeft: 10 }}>类型</span>
          <span style={{ flex: 1, paddingLeft: 10 }}>日志信息</span>
        </Flex>

        {/* 内容 */}
        {filtered.length === 0 ? (
          <div style={{ padding: '6rem 0', textAlign: 'center' }}>
            {search || showOnly ? (
              <Empty description="无匹配日志" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : isTerminal ? (
              <Empty description="运行已结束，无日志输出" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <Text type="secondary" style={{ fontSize: 14 }}>⏳ 正在连接日志流…</Text>
            )}
          </div>
        ) : (
          filtered.map((entry, i) => (
            <LogRow key={`${entry.ts}-${i}`} entry={entry} index={i} search={search} isDark={isDark} />
          ))
        )}
      </div>

      {/* 底部状态 */}
      <Flex justify="space-between" align="center" style={{ marginTop: 8, flexShrink: 0 }}>
        <Space size={12}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {liveLogs.length > 0 ? `${liveLogs.length} 条日志` : ''}
            {search && filtered.length !== liveLogs.length && `（筛选 ${filtered.length} 条）`}
          </Text>
          {logStatus && STATUS_CFG[logStatus] && (
            <Tag color={STATUS_CFG[logStatus].color}>{STATUS_CFG[logStatus].label}</Tag>
          )}
        </Space>
      </Flex>

      {/* CSS 变量 — 适配亮/暗主题 */}
      <style>{`
        .log-container {
          --log-border: ${borderSecondary};
          --log-line-num: ${token.colorTextQuaternary};
          --log-time: ${token.colorTextTertiary};
        }
        .log-row:hover {
          background: ${fillSecondary} !important;
        }
        .log-row[data-level="error"] {
          background: ${isDark ? 'rgba(207,46,46,0.08)' : '#fff0f0'};
        }
        .log-row[data-level="error"]:hover {
          background: ${isDark ? 'rgba(207,46,46,0.15)' : '#ffe3e3'} !important;
        }
        .log-row[data-level="warn"] {
          background: ${isDark ? 'rgba(234,197,79,0.06)' : '#fff8c5'};
        }
        .log-row[data-level="warn"]:hover {
          background: ${isDark ? 'rgba(234,197,79,0.12)' : '#fff4ce'} !important;
        }
        /* 平滑过度 */
        .log-row {
          transition: background 0.1s ease;
        }
      `}</style>
    </div>
  );
}
