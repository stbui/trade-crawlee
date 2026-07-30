'use client';

import { SendOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { Button, Input, Typography, Spin, Empty } from 'antd';
import { useState, useRef, useEffect } from 'react';
import styled from 'styled-components';

import { THEME } from '../theme';

const T = THEME;

const Panel = styled.div<{ $open: boolean; $full?: boolean }>`
  width: ${p => p.$full ? '100%' : p.$open ? '380px' : '0'};
  overflow: hidden;
  border-left: ${p => p.$open ? `1px solid ${T.sep}` : 'none'};
  display: flex;
  flex-direction: column;
  background: #fff;
  transition: width 0.2s;
  flex-shrink: 0;
`;

const PanelInner = styled.div<{ $full?: boolean }>`
  width: ${p => p.$full ? '100%' : '380px'};
  display: flex;
  flex-direction: column;
  height: 100%;
`;

const Header = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding: 1rem 1.2rem; border-bottom: 1px solid ${T.sep};
`;

const Messages = styled.div<{ $full?: boolean }>`
  flex: 1; overflow-y: auto; padding: 1.2rem;
  display: flex; flex-direction: column; gap: 1rem;
`;

const MsgBubble = styled.div<{ $role: 'user' | 'ai'; $full?: boolean }>`
  padding: 0.8rem 1rem; border-radius: 8px;
  font-size: 1.3rem; line-height: 1.6;
  background: ${p => p.$role === 'user' ? `${T.primary  }12` : T.bgMuted};
  align-self: ${p => p.$role === 'user' ? 'flex-end' : 'flex-start'};
  max-width: ${p => p.$full ? '100%' : '90%'};
  white-space: pre-wrap;
  word-break: break-word;
`;

const CodeBlock = styled.div<{ $full?: boolean }>`
  background: #1e1e1e; color: #d4d4d4; border-radius: 6px;
  font-family: 'IBM Plex Mono', Consolas, monospace;
  font-size: 1.2rem; padding: 0.8rem; margin: 0.4rem 0;
  overflow-x: auto; white-space: pre; max-height: ${p => p.$full ? '400px' : '300px'};
  overflow-y: auto;
`;

const InputArea = styled.div`
  padding: 0.8rem 1.2rem; border-top: 1px solid ${T.sep}; display: flex; gap: 0.6rem;
  align-items: flex-end;
`;

interface ChatMessage {
  role: 'user' | 'ai'
  content: string
  code?: string
  inputSchema?: Record<string, unknown>
}

interface AiChatPanelProps {
  open: boolean
  onToggle: () => void
  currentCode: string
  inputSchema: Record<string, unknown>
  onApplyCode: (code: string, schema: Record<string, unknown>) => void
  /** 全宽模式（默认 false），用于嵌入编辑器区域时铺满宽度 */
  fullWidth?: boolean
}

export const AiToggleBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex; align-items: center; gap: 0.4rem;
  border: 1px solid ${p => p.$active ? T.primary : T.border};
  color: ${p => p.$active ? T.primary : T.text};
  background: ${p => p.$active ? `${T.primary  }0a` : T.bgMuted};
  font-size: 1.3rem; font-weight: 500; padding: 0.4rem 0.8rem; border-radius: 6px;
  cursor: pointer;
  &:hover { border-color: ${T.primary}; color: ${T.primary}; }
`;

export default function AiChatPanel({ open, onToggle: _onToggle, currentCode, inputSchema, onApplyCode, fullWidth }: AiChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const msgsEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    msgsEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput('');
    setMessages(m => [...m, { role: 'user', content: q }]);
    setLoading(true);

    try {
      const r = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentCode, prompt: q, inputSchema }),
      });
      const j = await r.json();
      if (j.error_code === 0 && j.data) {
        const aiMsg: ChatMessage = {
          role: 'ai',
          content: j.data.explanation || j.data.raw || '已生成代码',
          code: j.data.code,
          inputSchema: j.data.inputSchema,
        };
        setMessages(m => [...m, aiMsg]);
      } else {
        setMessages(m => [...m, { role: 'ai', content: `出错了: ${j.msg}` }]);
      }
    } catch (e: any) {
      setMessages(m => [...m, { role: 'ai', content: `请求失败: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // 清空对话
  const handleClear = () => setMessages([]);

  return (
    <Panel $open={open} $full={fullWidth}>
      <PanelInner $full={fullWidth}>
        <Header>
          <Typography.Text strong style={{ fontSize: 15 }}>AI 代码助手</Typography.Text>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            {messages.length > 0 && (
              <Button size="small" onClick={handleClear}>清空</Button>
            )}
            <Button type="text" size="small" icon={<CloseOutlined />} onClick={_onToggle} />
          </div>
        </Header>
        <Messages $full={fullWidth}>
          {messages.length === 0 ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Empty description={
                <span>
                  <Typography.Text type="secondary">描述你想实现的 Actor 功能，我来生成代码。</Typography.Text>
                  <br /><br />
                  <Typography.Text type="secondary" style={{ fontSize: '1.2rem' }}>
                    例如：<em>"创建一个爬取微博热搜的 Actor，输入关键词，输出热搜标题和热度"</em>
                  </Typography.Text>
                </span>
              } />
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i}>
                <MsgBubble $role={m.role} $full={fullWidth}>{m.content}</MsgBubble>
                {m.code && (
                  <>
                    <CodeBlock $full={fullWidth}>{m.code}</CodeBlock>
                    <Button
                      type="primary"
                      size="small"
                      icon={<CheckOutlined />}
                      onClick={() => onApplyCode(m.code!, m.inputSchema || {})}
                      style={{ marginTop: 4 }}
                    >
                      应用到编辑器
                    </Button>
                  </>
                )}
              </div>
            ))
          )}
          {loading && (
            <div style={{ padding: '0.4rem 0' }}>
              <Spin size="small" /> <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 13 }}>AI 思考中...</Typography.Text>
            </div>
          )}
          <div ref={msgsEnd} />
        </Messages>
        <InputArea>
          <Input.TextArea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="描述 Actor 功能..."
            rows={2}
            style={{ fontSize: 13 }}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            disabled={!input.trim() || loading}
            onClick={handleSend}
          >
            发送
          </Button>
        </InputArea>
      </PanelInner>
    </Panel>
  );
}
