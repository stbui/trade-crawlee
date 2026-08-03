import dayjs from 'dayjs';
import { useState, useEffect, useRef } from 'react';

import { getToken } from '@/lib/api-client';

/** 结构化日志条目 */
export interface LogEntry {
  ts: string    // YYYY-MM-DD HH:mm:ss 格式时间戳
  level: string // info | warn | error | debug
  msg: string   // 日志消息正文
  line: number  // 原始日志行号（从 1 起；筛选/搜索后仍对应原位置）
}

/** crawlee Statistics 噪音行（每次运行结束都会打印，无信息量，过滤不展示） */
const NOISE_LOG_RE = /^(Finished! Total \d+ requests:|Final request statistics:)/;

/** 是否日志噪音（crawlee 统计块） */
function isNoiseLog(message: string): boolean {
  return NOISE_LOG_RE.test(message || '');
}

/**
 * SSE 日志流 Hook
 *
 * 通过 EventSource 订阅实时日志流，返回结构化日志数组。
 * 已完成运行也会通过 SSE 发送全部历史日志。
 * REST API 兜底（SSE 连接失败时）。
 */
export function useSSELog(runId: string | undefined, activeTab: string) {
  const [liveLogs, setLiveLogs] = useState<LogEntry[]>([]);
  const [logStatus, setLogStatus] = useState('');
  const [truncated, setTruncated] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  /** 将原始日志转为结构化 LogEntry（line 为原始行号，从 1 起） */
  function toEntry(ts: string, level: string, msg: string, line: number): LogEntry {
    const time = ts ? dayjs(ts).format('YYYY-MM-DD HH:mm:ss') : '';
    return { ts: time, level: level || 'info', msg: msg || '', line };
  }

  useEffect(() => {
    if (activeTab !== 'log' || !runId) return;

    setLiveLogs([]);
    setLogStatus('');
    setTruncated(false);
    let seq = 0; // 本次会话收到的原始行号

    // EventSource 无法携带 Authorization header → 用 ?token= query（后端守卫支持）
    const token = getToken();
    const es = new EventSource(`/v2/actor-runs/${runId}/log/stream${token ? `?token=${encodeURIComponent(token)}` : ''}`);
    let receivedEvent = false;

    es.onmessage = (e) => {
      receivedEvent = true;
      try {
        const d = JSON.parse(e.data);
        if (d.type === 'log') {
          if (isNoiseLog(d.message || '')) return;
          const entry = toEntry(d.timestamp || d.createdAt, d.level || 'info', d.message || '', ++seq);
          setLiveLogs(l => [...l.slice(-500), entry]);
          if (seq > 500) setTruncated(true);
        }
        if (d.type === 'status') setLogStatus(d.status);
        if (d.type === 'done') { setLogStatus(d.status); es.close(); }
      } catch { /* 忽略 */ }
    };

    es.onerror = () => {
      if (!receivedEvent) {
        // SSE 连接失败或未收到事件：通过 REST API 兜底（带 Bearer）
        fetch(`/v2/actor-runs/${runId}/log`, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        })
          .then(r => r.json())
          .then(j => {
            const data = j?.data ?? null;
            if (!data) return;
            // v2 返回纯文本（换行分隔）；兼容旧 {items} 形态
            const logs: any[] = typeof data === 'string'
              ? data.split('\n').filter(Boolean).filter((line: string) => !isNoiseLog(line)).map((line: string) => ({
                  timestamp: new Date().toISOString(), level: 'info', message: line,
                }))
              : (data.items ?? []).filter((l: any) => !isNoiseLog(l.message));
            if (Array.isArray(logs) && logs.length > 0) {
              setTruncated(logs.length > 500);
              const sliced = logs.slice(-500);
              const offset = logs.length - sliced.length;
              setLiveLogs(sliced.map((log: any, idx: number) =>
                toEntry(log.timestamp || log.createdAt, log.level || 'info', log.message || '', offset + idx + 1),
              ));
              setLogStatus('succeeded');
            }
          })
          .catch(() => {});
      }
      es.close();
    };

    return () => { es.close(); };
  }, [activeTab, runId]);

  return { liveLogs, logStatus, logRef, truncated };
}
