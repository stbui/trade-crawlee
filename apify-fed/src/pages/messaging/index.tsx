'use client';

/**
 * Apify Messaging — 消息通知中心
 * 从后端 GET /api/messages 获取实时通知数据
 */

import { Tag, Spin } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import styled from 'styled-components';

import { THEME } from '@/components';

const C = THEME;
const BASE = '/api';

const Page = styled.div`background:#fff;min-height:100%;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;font-size:16px;color:${C.text};`;
const PH = styled.div`padding:1.829rem;`;
const PHH = styled.h1`font-size:2.286rem;line-height:2.743rem;font-weight:650;font-family:Inter,sans-serif;margin:0;`;
const PHD = styled.div`font-size:1.371rem;color:${C.textMuted};margin-top:0.4rem;`;

const TabsW = styled.div`display:flex;gap:0;border-bottom:1px solid ${C.border};padding:0 2.4rem;`;
const Tab = styled.button<{ $active: boolean }>`
  padding:0.8rem 1.6rem;font-size:1.4rem;font-weight:500;border:none;background:none;
  color:${p => p.$active ? C.text : C.textMuted};cursor:pointer;
  border-bottom:2px solid ${p => p.$active ? C.primary : 'transparent'};
  margin-bottom:-1px;transition:all .15s;&:hover{color:${C.text};}
`;

const List = styled.div`margin:0 2.4rem;padding-top:1.6rem;`;
const Item = styled.div<{ $read: boolean }>`
  display:flex;gap:1.2rem;padding:1.4rem;border:1px solid ${C.border};border-radius:8px;
  margin-bottom:1rem;cursor:pointer;transition:border-color .12s;
  background:${p => p.$read ? '#fff' : C.infoBg};opacity:${p => p.$read ? 0.7 : 1};
  &:hover{border-color:${C.primary};}
`;
const Icon = styled.div`width:40px;height:40px;border-radius:50%;background:${C.chipBg};display:flex;align-items:center;justify-content:center;color:${C.textMuted};flex-shrink:0;`;
const Body = styled.div`flex:1;min-width:0;`;
const ItemTitle = styled.div`font-size:1.5rem;font-weight:600;margin-bottom:0.4rem;display:flex;align-items:center;gap:0.6rem;`;
const ItemDesc = styled.p`font-size:1.2rem;color:${C.textMuted};margin:0;line-height:1.5;`;
const ItemTime = styled.div`font-size:1.2rem;color:${C.textSubtle};text-align:right;white-space:nowrap;`;
const LoadingWrap = styled.div`display:flex;justify-content:center;padding:6rem 0;`;
const ErrorWrap = styled.div`padding:6rem 2.4rem;text-align:center;color:#e03c31;font-size:1.5rem;`;
const Empty = styled.div`padding:6rem 2.4rem;text-align:center;color:${C.textMuted};font-size:1.5rem;`;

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

  return (
    <Page>
      <PH>
        <PHH>消息</PHH>
        <PHD>获取执行器、运行和平台活动的通知更新。</PHD>
      </PH>

      <TabsW>
        {[
          { k: 'all', l: '全部' },
          { k: 'unread', l: '未读' },
          { k: 'run', l: '运行' },
          { k: 'actor', l: '执行器' },
          { k: 'billing', l: '账单' },
        ].map(t => (
          <Tab key={t.k} $active={tab === t.k} onClick={() => setTab(t.k)}>{t.l}</Tab>
        ))}
      </TabsW>

      <List>
        {loading ? (
          <LoadingWrap><Spin tip="加载中..." /></LoadingWrap>
        ) : error ? (
          <ErrorWrap>{error}</ErrorWrap>
        ) : filtered.length === 0 ? (
          <Empty>暂无消息</Empty>
        ) : (
          filtered.map(m => (
            <Item key={m.id} $read={m.read || readIds.has(m.id)}
              onClick={() => setReadIds(p => { const n = new Set(p); if (n.has(m.id)) { n.delete(m.id); } else { n.add(m.id); } return n; })}>
              <Icon>{typeIcon[m.type] || '📌'}</Icon>
              <Body>
                <ItemTitle>
                  {m.title}
                  {!m.read && !readIds.has(m.id) && <Tag color="blue" style={{ fontSize: '1rem', padding: '0 6px', lineHeight: '18px', margin: 0 }}>新</Tag>}
                  {m.type === 'run' && (
                    <Tag color={m.title.includes('失败') || m.title.toLowerCase().includes('failed') ? 'red' : 'green'}
                      style={{ fontSize: '1rem', padding: '0 6px', lineHeight: '18px', margin: 0 }}>
                      {m.title.includes('失败') || m.title.toLowerCase().includes('failed') ? '失败' : '成功'}
                    </Tag>
                  )}
                </ItemTitle>
                <ItemDesc>{m.description}</ItemDesc>
              </Body>
              <ItemTime>{m.time}</ItemTime>
            </Item>
          ))
        )}
      </List>
    </Page>
  );
}
