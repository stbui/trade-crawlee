'use client';

/**
 * Actor Endpoints 页 — 交互式 API 控制台
 *
 * 展示所有可用 API 端点，支持点击展开 → 编辑请求参数 → 发送 → 查看响应。
 */

import { PlayCircleOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { useOne } from '@refinedev/core';
import { Tag, Typography, message } from 'antd';
import { useState } from 'react';
import { useParams } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

const T = THEME;

/* ================================================================
   样式
   ================================================================ */

const PageWrap = styled.div`padding: 0.8rem 0;`;

const SectionTitle = styled(Typography.Title)`&& { margin-top: 0; margin-bottom: 1.2rem; }`;

const EndpointCard = styled.div<{ $expanded: boolean }>`
  background: ${T.bg};
  border: 1px solid ${T.border};
  border-radius: 8px;
  margin-bottom: 0.8rem;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.12s;
  &:hover { border-color: ${T.primary}; }
`;

const EndpointHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem 1.2rem;
`;

const MethodTag = styled(Tag)<{ $method: string }>`
  && {
    min-width: 56px;
    text-align: center;
    font-size: 1.1rem;
    font-weight: 700;
    font-family: 'IBM Plex Mono', monospace;
    text-transform: uppercase;
    flex-shrink: 0;
    border: none;
    color: #fff;
    background: ${p =>
    p.$method === 'GET' ? '#22b455' :
      p.$method === 'POST' ? '#246dff' :
        p.$method === 'PUT' ? '#d48806' :
          p.$method === 'DELETE' ? '#e03c31' : '#999'};
  }
`;

const EndpointPath = styled.code`
  flex: 1;
  font-size: 1.3rem;
  color: ${T.text};
  font-family: 'IBM Plex Mono', monospace;
`;

const EndpointDesc = styled.span`
  font-size: 1.2rem;
  color: ${T.textMuted};
  white-space: nowrap;
`;

const EndpointBody = styled.div`
  border-top: 1px solid ${T.border};
  padding: 1.2rem;
  background: ${T.bgMuted};
`;

const Label = styled.div`
  font-size: 1.2rem;
  font-weight: 600;
  color: ${T.text};
  margin-bottom: 0.6rem;
`;

const StyledTextarea = styled.textarea`
  width: 100%;
  min-height: 120px;
  padding: 0.8rem;
  border: 1px solid ${T.border};
  border-radius: 6px;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 1.2rem;
  line-height: 1.5;
  resize: vertical;
  background: #1e1e1e;
  color: #d4d4d4;
  &:focus { outline: none; border-color: ${T.primary}; }
`;

const SendBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 1.2rem;
  margin-top: 0.8rem;
  border: none;
  border-radius: 6px;
  background: ${T.primary};
  color: #fff;
  font-size: 1.3rem;
  font-weight: 500;
  cursor: pointer;
  &:hover { opacity: 0.85; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const ResponseBlock = styled.div`
  margin-top: 1rem;
  border: 1px solid ${T.border};
  border-radius: 6px;
  overflow: hidden;
`;

const ResponseHeader = styled.div<{ $ok: boolean }>`
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem 0.8rem;
  background: ${p => p.$ok ? '#e6ffed' : '#fff2f0'};
  font-size: 1.2rem;
  font-family: 'IBM Plex Mono', monospace;
`;

const ResponseBody = styled.pre`
  margin: 0;
  padding: 0.8rem;
  background: #1e1e1e;
  color: #d4d4d4;
  font-size: 1.2rem;
  font-family: 'IBM Plex Mono', monospace;
  max-height: 400px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
`;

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
  const { actorId } = useParams<{ actorId: string }>();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [responses, setResponses] = useState<Record<string, { status: number; body: string; ok: boolean } | null>>({});
  const [sending, setSending] = useState<string | null>(null);

  if (loading || !actor) return <PageLoader />;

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
    <PageWrap>
      <SectionTitle level={4}>API 接口</SectionTitle>
      <Typography.Paragraph type="secondary" style={{ fontSize: '1.2rem', marginBottom: '1.6rem' }}>
        点击端点展开请求编辑器，直接发送测试请求
      </Typography.Paragraph>

      {endpoints.map(ep => {
        const key = `${ep.method} ${ep.path}`;
        const isExpanded = expanded === ep.path;
        const response = responses[key];
        const bodyVal = bodies[ep.path] !== undefined ? bodies[ep.path] : (ep.defaultBody || '');

        return (
          <EndpointCard key={ep.path} $expanded={!!isExpanded}>
            <EndpointHeader onClick={() => toggleExpand(ep.path)}>
              {isExpanded ? <DownOutlined style={{ fontSize: '1rem', color: T.textMuted }} /> : <RightOutlined style={{ fontSize: '1rem', color: T.textMuted }} />}
              <MethodTag $method={ep.method}>{ep.method}</MethodTag>
              <EndpointPath>{ep.path.replace(actorId || '', '{actorId}')}</EndpointPath>
              <EndpointDesc>{ep.description}</EndpointDesc>
            </EndpointHeader>

            {isExpanded && (
              <EndpointBody onClick={e => e.stopPropagation()}>
                <Label>请求 URL</Label>
                <code style={{ fontSize: '1.2rem', color: T.textMuted, display: 'block', marginBottom: '1rem' }}>
                  {baseUrl}{ep.path}
                </code>

                {ep.hasBody && (
                  <>
                    <Label>请求体 (JSON)</Label>
                    <StyledTextarea
                      value={bodyVal}
                      onChange={e => handleBodyChange(ep.path, e.target.value)}
                      spellCheck={false}
                    />
                  </>
                )}

                <SendBtn onClick={() => handleSend(ep)} disabled={sending === key}>
                  <PlayCircleOutlined /> {sending === key ? '发送中...' : '发送请求'}
                </SendBtn>

                {response && (
                  <ResponseBlock>
                    <ResponseHeader $ok={response.ok}>
                      <span>HTTP {response.status || 'ERR'}</span>
                      <span>{response.ok ? '✅' : '❌'}</span>
                    </ResponseHeader>
                    <ResponseBody>{response.body}</ResponseBody>
                  </ResponseBlock>
                )}
              </EndpointBody>
            )}
          </EndpointCard>
        );
      })}
    </PageWrap>
  );
}
