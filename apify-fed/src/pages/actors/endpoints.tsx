'use client';

/**
 * Actor Endpoints 页 — 交互式 API 控制台
 *
 * 展示所有可用 API 端点，支持点击展开 → 编辑请求参数 → 发送 → 查看响应。
 */

import { PlayCircleOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { useOne } from '@refinedev/core';
import { App, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useParams } from 'react-router';
import { ContentContainer , DetailSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

/* ================================================================
   API 端点定义
   ================================================================ */

interface EndpointDef {
  method: string
  path: string
  description: string
  /** 是否需要请求体编辑器 */
  hasBody?: boolean
  /** 默认请求体模板 */
  defaultBody?: string
}

function getEndpoints(actorId: string): EndpointDef[] {
  return [
    { method: 'GET', path: `/api/actors/${actorId}`, description: '获取 Actor 详情' },
    { method: 'PUT', path: `/api/actors/${actorId}`, description: '更新 Actor', hasBody: true,
      defaultBody: JSON.stringify({ sourceCode: '// 修改代码...\nreturn { success: true };' }, null, 2) },
    { method: 'POST', path: `/api/actors/${actorId}/runs`, description: '运行 Actor', hasBody: true,
      defaultBody: JSON.stringify({ input: {} }, null, 2) },
    { method: 'GET', path: `/api/actors/${actorId}/runs`, description: '获取运行记录列表' },
    { method: 'GET', path: `/api/actors/${actorId}/builds`, description: '获取构建版本列表' },
    { method: 'GET', path: `/api/actors/${actorId}/versions`, description: '获取版本历史' },
    { method: 'GET', path: `/api/actors/${actorId}/issues`, description: '获取 Issue 列表' },
    { method: 'GET', path: `/api/actors/${actorId}/schedules`, description: '获取调度配置' },
  ];
}

/* ================================================================
   主组件
   ================================================================ */

export default function ActorEndpointsPage() {
  const { message } = App.useApp();
  const { actorId } = useParams<{ actorId: string }>();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [responses, setResponses] = useState<Record<string, { status: number; body: string; ok: boolean } | null>>({});
  const [sending, setSending] = useState<string | null>(null);

  if (loading || !actor) return <DetailSkeleton />;

  const endpoints = getEndpoints(actorId!);
  const baseUrl = window.location.origin;

  const toggleExpand = (path: string) => {
    setExpanded(prev => prev === path ? null : path);
  };

  const handleSend = async (ep: EndpointDef) => {
    const key = `${ep.method} ${ep.path}`;
    setSending(key);
    setResponses(prev => ({ ...prev, [key]: null }));

    try {
      const options: RequestInit = { method: ep.method };
      if (ep.hasBody && bodies[ep.path]) {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = bodies[ep.path];
      }
      const startTime = Date.now();
      const res = await fetch(ep.path, options);
      const duration = Date.now() - startTime;
      const bodyText = await res.text();

      // 尝试格式化 JSON
      let displayBody = bodyText;
      try { displayBody = JSON.stringify(JSON.parse(bodyText), null, 2); } catch {}

      setResponses(prev => ({
        ...prev,
        [key]: { status: res.status, body: displayBody, ok: res.ok },
      }));
      message.success(`${ep.method} ${ep.path} → ${res.status} (${duration}ms)`);
    } catch (err: any) {
      setResponses(prev => ({
        ...prev,
        [key]: { status: 0, body: `请求失败: ${err.message}`, ok: false },
      }));
    } finally {
      setSending(null);
    }
  };

  const handleBodyChange = (path: string, value: string) => {
    setBodies(prev => ({ ...prev, [path]: value }));
  };

  return (
    <ContentContainer>
      <Typography.Title level={4} className="!mt-0 !mb-5">API 接口</Typography.Title>
      <Typography.Paragraph type="secondary" className="text-xs mb-6">
        点击端点展开请求编辑器，直接发送测试请求
      </Typography.Paragraph>

      {endpoints.map(ep => {
        const key = `${ep.method} ${ep.path}`;
        const isExpanded = expanded === ep.path;
        const response = responses[key];
        const bodyVal = bodies[ep.path] !== undefined ? bodies[ep.path] : (ep.defaultBody || '');

        return (
          <div key={`${ep.method} ${ep.path}`} className="mb-3 cursor-pointer overflow-hidden rounded-lg border border-neutral-200 bg-white transition-[border-color] duration-100 hover:border-primary">
            <div onClick={() => toggleExpand(ep.path)} className="flex items-center gap-4 px-5 py-4">
              {isExpanded ? <DownOutlined className="text-base text-neutral-500" /> : <RightOutlined className="text-base text-neutral-500" />}
              <Tag className="m-0 min-w-14 shrink-0 border-0 text-center font-mono text-lg font-bold uppercase" style={{ color: '#fff', background: ep.method === 'GET' ? '#22b455' : ep.method === 'POST' ? '#246dff' : ep.method === 'PUT' ? '#d48806' : ep.method === 'DELETE' ? '#e03c31' : '#999' }}>{ep.method}</Tag>
              <code className="flex-1 font-mono text-xl text-neutral-900">{ep.path.replace(actorId || '', '{actorId}')}</code>
              <span className="whitespace-nowrap text-lg text-neutral-500">{ep.description}</span>
            </div>

            {isExpanded && (
              <div onClick={e => e.stopPropagation()} className="border-t border-neutral-200 bg-neutral-100 p-5">
                <div className="mb-2.5 text-lg font-semibold text-neutral-900">请求 URL</div>
                <code className="mb-4 block text-lg text-neutral-500">
                  {baseUrl}{ep.path}
                </code>

                {ep.hasBody && (
                  <>
                    <div className="mb-2.5 text-lg font-semibold text-neutral-900">请求体 (JSON)</div>
                    <textarea
                      value={bodyVal}
                      onChange={e => handleBodyChange(ep.path, e.target.value)}
                      spellCheck={false}
                      className="w-full min-h-[120px] resize-y rounded-md border border-neutral-200 bg-[#1e1e1e] p-3 font-mono text-lg leading-normal text-[#d4d4d4] focus:border-primary focus:outline-none"
                    />
                  </>
                )}

                <button onClick={() => handleSend(ep)} disabled={sending === key} className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-primary px-5 py-2 text-xl font-medium text-white hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50">
                  <PlayCircleOutlined /> {sending === key ? '发送中...' : '发送请求'}
                </button>

                {response && (
                  <div className="mt-4 overflow-hidden rounded-md border border-neutral-200">
                    <div className={cn('flex items-center gap-2.5 px-3 py-2 font-mono text-lg', response.ok ? 'bg-success-bg' : 'bg-failed-bg')}>
                      <span>HTTP {response.status || 'ERR'}</span>
                      <span>{response.ok ? '✅' : '❌'}</span>
                    </div>
                    <pre className="m-0 max-h-[400px] overflow-auto whitespace-pre-wrap break-all bg-[#1e1e1e] p-3 font-mono text-lg text-[#d4d4d4]">{response.body}</pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </ContentContainer>
  );
}
