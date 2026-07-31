'use client';

/**
 * Apify Messaging — 消息通知中心
 * 从后端 GET /api/messages 获取实时通知数据
 */

import { Tag, Spin } from 'antd';
import { useState, useEffect, useCallback } from 'react';

import { EmptyState , ListSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import { Page } from '@/components';

const BASE = '/api';

type Msg = {
  id: string
  title: string
  description: string
  time: string
  type: 'run' | 'actor' | 'platform' | 'billing'
  read: boolean
  actorName?: string
  runId?: string
}

const typeIcon: Record<string, string> = { run: '▶', actor: '📦', platform: '⚙', billing: '💰' };

export default function MessagingPage() {
  const [tab, setTab] = useState('all');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [readIds, setReadIds] = useState<Set<string>>(new Set());

  /** 从后端加载消息列表 */
  const fetchMessages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await fetch(`${BASE}/messages`);
      if (!r.ok) throw new Error(`请求失败 (${r.status})`);
      const j = await r.json();
      // 支持两种响应格式：标准封装 {error_code, data} 或直接返回数组
      const list = Array.isArray(j) ? j : (j.data ?? []);
      setMessages(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载消息失败';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchMessages(); }, [fetchMessages]);

  const filtered = tab === 'all'
    ? messages
    : tab === 'unread'
      ? messages.filter(m => !m.read && !readIds.has(m.id))
      : messages.filter(m => m.type === tab);

  const TABS = [
    { key: 'all', label: '全部' },
    { key: 'unread', label: '未读' },
    { key: 'run', label: '运行' },
    { key: 'actor', label: '执行器' },
    { key: 'billing', label: '账单' },
  ];

  return (
    <Page title="消息" description="获取执行器、运行和平台活动的通知更新。"
      tabs={TABS} activeTab={tab} onTabChange={setTab}
    >
        {loading ? (
          <ListSkeleton />
        ) : error ? (
          <div className="px-10 py-24 text-center text-2xl text-failed">{error}</div>
        ) : filtered.length === 0 ? (
          <EmptyState className="text-2xl">暂无消息</EmptyState>
        ) : (
          filtered.map(m => (
            <div key={m.id} className={cn('mb-4 flex cursor-pointer gap-5 rounded-lg border border-neutral-200 p-5 transition-[border-color] duration-100 hover:border-primary', m.read || readIds.has(m.id) ? 'bg-white opacity-70' : 'bg-running-bg opacity-100')}
              onClick={() => setReadIds(p => { const n = new Set(p); if (n.has(m.id)) { n.delete(m.id); } else { n.add(m.id); } return n; })}>
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-chip text-neutral-500">{typeIcon[m.type] || '📌'}</div>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2.5 text-2xl font-semibold">
                  {m.title}
                  {!m.read && !readIds.has(m.id) && <Tag color="blue" className="text-base px-1.5 leading-[18px] m-0">新</Tag>}
                  {m.type === 'run' && (
                    <Tag color={m.title.includes('失败') || m.title.toLowerCase().includes('failed') ? 'red' : 'green'}
                      className="text-base px-1.5 leading-[18px] m-0">
                      {m.title.includes('失败') || m.title.toLowerCase().includes('failed') ? '失败' : '成功'}
                    </Tag>
                  )}
                </div>
                <p className="m-0 text-lg leading-normal text-neutral-500">{m.description}</p>
              </div>
              <div className="whitespace-nowrap text-right text-lg text-neutral-400">{m.time}</div>
            </div>
          ))
        )}
    </Page>
  );
}
