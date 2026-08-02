import dayjs from 'dayjs';
import { useState, useEffect, useRef } from 'react';

/** 结构化日志条目 */
export interface LogEntry {
  ts: string    // HH:mm:ss 格式时间戳
  level: string // info | warn | error | debug
  msg: string   // 日志消息正文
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
  const logRef = useRef<HTMLDivElement>(null);

  /** 将原始日志转为结构化 LogEntry */
  function toEntry(ts: string, level: string, msg: string): LogEntry {
    const time = ts ? dayjs(ts).format('YYYY-MM-DD HH:mm:ss') : '';
    return { ts: time, level: level || 'info', msg: msg || '' };
  }

  useEffect(() => {
    if (activeTab !== 'log' || !runId) return;

    setLiveLogs([]);
    setLogStatus('');

    const es = new EventSource(`/v2/actor-runs/${runId}/log/stream`);
    let receivedEvent = false;

    es.onmessage = (e) => {
      receivedEvent = true;
      try {
        const d = JSON.parse(e.data);
        if (d.type === 'log') {
          const entry = toEntry(d.timestamp || d.createdAt, d.level || 'info', d.message || '');
          setLiveLogs(l => [...l.slice(-500), entry]);
        }
        if (d.type === 'status') setLogStatus(d.status);
        if (d.type === 'done') { setLogStatus(d.status); es.close(); }
      } catch { /* 忽略 */ }
    };

    es.onerror = () => {
      if (!receivedEvent) {
        // SSE 连接失败或未收到事件：通过 REST API 兜底
        fetch(`/v2/actor-runs/${runId}/log`)
          .then(r => r.json())
          .then(j => {
            const data = j?.data ?? null;
            if (!data) return;
            // v2 返回纯文本（换行分隔）；兼容旧 {items} 形态
            const logs: any[] = typeof data === 'string'
              ? data.split('\n').filter(Boolean).map((line: string) => ({
                  timestamp: new Date().toISOString(), level: 'info', message: line,
                }))
              : (data.items ?? []);
            if (Array.isArray(logs) && logs.length > 0) {
              setLiveLogs(logs.map((log: any) =>
                toEntry(log.timestamp || log.createdAt, log.level || 'info', log.message || ''),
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

  return { liveLogs, logStatus, logRef };
}
