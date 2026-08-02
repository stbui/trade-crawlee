'use client';

import { SendOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { Button, Input, Typography, Spin, Empty } from 'antd';
import { useState, useRef, useEffect } from 'react';

import { cn } from '../lib/cn';
import type { AiGenerateRequest } from '@/types/ai';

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

/** AI 开关按钮（挂在编辑器工具栏上） */
export const AiToggleBtn = ({
  $active, children, className, ...rest
}: { $active?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    {...rest}
    className={cn(
      'inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-lg font-medium',
      $active
        ? 'border-primary bg-primary/5 text-primary'
        : 'border-line bg-bg-muted text-body hover:border-primary hover:text-primary',
      className,
    )}
  >
    {children}
  </button>
);

export default function AiChatPanel({ open, onToggle: _onToggle, currentCode, inputSchema, onApplyCode, fullWidth }: AiChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const msgsEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    msgsEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  /** 统一生成请求：聊天与 URL 快速生成共用 */
  const doGenerate = async (payload: AiGenerateRequest) => {
    setLoading(true);
    try {
      const r = await fetch('/v2/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (j && j.data !== undefined) {
        const aiMsg: ChatMessage = {
          role: 'ai',
          content: j.data.explanation || j.data.raw || '已生成代码',
          code: j.data.code,
          inputSchema: j.data.inputSchema,
        };
        setMessages(m => [...m, aiMsg]);
      } else {
        setMessages(m => [...m, { role: 'ai', content: `出错了: ${j.msg || '生成失败'}` }]);
      }
    } catch (e: any) {
      setMessages(m => [...m, { role: 'ai', content: `请求失败: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput('');
    setMessages(m => [...m, { role: 'user', content: q }]);
    await doGenerate({ currentCode, prompt: q, inputSchema });
  };

  /** URL 快速生成：校验地址 → 确认 → 后端抓取页面结构后生成代码 */
  const handleUrlConfirm = async () => {
    const raw = urlInput.trim();
    if (!raw || loading) return;
    let parsed: URL;
    try {
      parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error();
    } catch {
      setUrlError('请输入合法的 http/https 地址');
      return;
    }
    setUrlError('');
    setUrlInput('');
    setMessages(m => [...m, { role: 'user', content: `请为 ${parsed.href} 生成采集代码` }]);
    await doGenerate({
      currentCode,
      prompt: `请为 URL ${parsed.href} 生成 Crawlee 采集代码，先抓取页面并基于真实页面结构设计提取逻辑。`,
      inputSchema,
      targetUrl: parsed.href,
    });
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
    <div
      className={cn(
        'flex shrink-0 flex-col overflow-hidden bg-surface transition-[width] duration-200',
        fullWidth ? 'w-full' : open ? 'w-[380px]' : 'w-0',
        open && !fullWidth && 'border-l border-line',
      )}
    >
      <div className={cn('flex h-full flex-col', fullWidth ? 'w-full' : 'w-[380px]')}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <Typography.Text strong className="text-base">AI 代码助手</Typography.Text>
          <div className="flex gap-1 items-center">
            {messages.length > 0 && (
              <Button size="small" onClick={handleClear}>清空</Button>
            )}
            <Button type="text" size="small" icon={<CloseOutlined />} onClick={_onToggle} />
          </div>
        </div>
        <div className="border-b border-line px-5 py-3">
          <div className="mb-1 text-sm font-medium">URL 快速生成</div>
          <div className="flex items-center gap-2">
            <Input
              value={urlInput}
              onChange={e => { setUrlInput(e.target.value); if (urlError) setUrlError(''); }}
              onPressEnter={handleUrlConfirm}
              placeholder="输入目标页面地址，如 https://example.com"
              disabled={loading}
              allowClear
              status={urlError ? 'error' : undefined}
              className="text-sm"
            />
            <Button
              type="primary"
              disabled={!urlInput.trim() || loading}
              loading={loading}
              onClick={handleUrlConfirm}
            >
              确认
            </Button>
          </div>
          {urlError && <div className="mt-1 text-xs text-failed">{urlError}</div>}
          <div className="mt-1 text-xs text-muted">服务端将先抓取页面分析结构，再生成对应的采集代码</div>
        </div>
        <div className={cn('flex flex-1 flex-col gap-4 overflow-y-auto p-5')}>
          {messages.length === 0 ? (
            <div className="flex-1 flex items-center justify-center">
              <Empty description={
                <span>
                  <Typography.Text type="secondary">描述你想实现的 Actor 功能，我来生成代码。</Typography.Text>
                  <br /><br />
                  <Typography.Text type="secondary" className="text-xs">
                    例如：<em>"创建一个爬取微博热搜的 Actor，输入关键词，输出热搜标题和热度"</em>
                  </Typography.Text>
                </span>
              } />
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i}>
                <div
                  className={cn(
                    'whitespace-pre-wrap break-words rounded-lg px-4 py-3 text-sm leading-6',
                    m.role === 'user' ? 'self-end bg-primary/7' : 'self-start bg-bg-muted',
                    fullWidth ? 'max-w-full' : 'max-w-[90%]',
                  )}
                >
                  {m.content}
                </div>
                {m.code && (
                  <>
                    <pre
                      className={cn(
                        'my-2 overflow-x-auto overflow-y-auto whitespace-pre rounded-md bg-code-bg p-3 font-mono text-lg text-code-text',
                        fullWidth ? 'max-h-[400px]' : 'max-h-[300px]',
                      )}
                    >
                      {m.code}
                    </pre>
                    <Button
                      type="primary"
                      size="small"
                      icon={<CheckOutlined />}
                      onClick={() => onApplyCode(m.code!, m.inputSchema || {})}
                      className="mt-1"
                    >
                      应用到编辑器
                    </Button>
                  </>
                )}
              </div>
            ))
          )}
          {loading && (
            <div className="py-1">
              <Spin size="small" /> <Typography.Text type="secondary" className="ml-2 text-sm">AI 思考中...</Typography.Text>
            </div>
          )}
          <div ref={msgsEnd} />
        </div>
        <div className="flex items-end gap-3 border-t border-line px-5 py-3">
          <Input.TextArea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="描述 Actor 功能..."
            rows={2}
            className="text-sm"
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            disabled={!input.trim() || loading}
            onClick={handleSend}
          >
            发送
          </Button>
        </div>
      </div>
    </div>
  );
}
