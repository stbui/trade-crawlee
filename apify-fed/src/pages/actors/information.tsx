'use client';

/**
 * Actor Information 页 — 1:1 复刻官方
 * 完整 Markdown 渲染 + TOC + 多 Tab 切换（说明/变更日志/输入/输出）
 */

import { useOne } from '@refinedev/core';
import { useState, useEffect } from 'react';
import { useParams } from 'react-router';

import { THEME , DetailSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

import { mdToHtml } from './information/utils';
import type { Tab } from './information/utils';
export default function ActorInformationPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const [tab, setTab] = useState<Tab>('readme');

  const switchBtnCls =
    'h-7 cursor-pointer rounded-md border px-3 font-sans text-xl font-medium hover:text-neutral-900';
  const [versions, setVersions] = useState<any[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);

  // 取版本历史（变更日志用）
  useEffect(() => {
    if (tab !== 'changelog' || !actorId || versions.length > 0) return;
    setVersionsLoading(true);
    fetch(`/api/actors/${actorId}/versions`)
      .then(r => r.json())
      .then(j => { if (j.error_code === 0) setVersions(j.data?.items || []); })
      .catch(() => console.warn('获取版本历史失败'))
      .finally(() => setVersionsLoading(false));
  }, [tab, actorId]);

  if (loading || !actor) return <DetailSkeleton />;

  // 渲染说明（README）
  const renderReadme = () => {
    const source = actor.description || `# ${actor.name}\n暂无描述。`;
    const { html, toc } = mdToHtml(source);

    return (
      <div className="flex gap-10">
        <nav className="sticky top-6 max-h-[calc(100vh-200px)] w-[200px] shrink-0 self-start overflow-y-auto">
          <div className="mb-2.5 text-lg font-semibold uppercase tracking-[0.5px] text-neutral-500">
            目录
          </div>
          {toc.length > 0 ? (
            <div className="flex flex-col gap-0.5">
              {toc.map((item, i) => (
                <button key={i} onClick={() => {
                  document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
                }} style={{ paddingLeft: `${item.depth * 1.2}rem` }}
                className={cn('block w-full cursor-pointer border-0 bg-transparent py-0.5 text-left font-sans text-xl leading-normal hover:text-neutral-900')}
                >
                  {item.text}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-lg text-neutral-500">无目录</div>
          )}
        </nav>
        <div className="markdown-body min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    );
  };

  // 渲染变更日志
  const renderChangelog = () => {
    if (versionsLoading) return <DetailSkeleton />;
    if (versions.length === 0) return (
      <div className="p-12 text-center text-xl text-neutral-500">
        暂无版本历史记录
      </div>
    );
    return (
      <div>
        {versions.map((v: any, i: number) => {
          // 后端返回 snake_case 字段（created_at / change_note / input_schema）
          let inputFields: string[] = [];
          try {
            const schema = typeof v.input_schema === 'string' ? JSON.parse(v.input_schema) : v.input_schema;
            inputFields = Object.keys(schema?.properties ?? {});
          } catch { /* 忽略解析失败 */ }
          return (
            <div key={v.id || i} className="mb-5 rounded-lg border border-neutral-200 bg-white p-6">
              <div className="mb-1 text-xl font-semibold text-neutral-900">v{v.version}</div>
              <div className="mb-2 text-lg text-neutral-500">
                {v.created_at ? new Date(v.created_at).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : ''}
                {v.change_note ? ` · ${v.change_note}` : ''}
              </div>
              {inputFields.length > 0 && (
                <div className="text-xs text-[#999] mt-1">
                  输入字段: {inputFields.join(', ').slice(0, 200)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // 渲染输入 Schema
  const renderInput = () => {
    const schema = actor.inputSchema as Record<string, any> | undefined;
    const props = schema?.properties;
    if (!props || Object.keys(props).length === 0) return (
      <div className="p-12 text-center text-xl text-neutral-500">
        暂未配置输入 Schema
      </div>
    );
    return (
      <div>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr style={{ background: THEME.bgMuted }}>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>字段</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>类型</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>必填</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>描述</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>默认值</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(props).map(([key, val]: [string, any]) => (
              <tr key={key}>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}`, fontWeight: 600 }}>{key}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}` }}><code>{val.type || '-'}</code></td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}` }}>{schema.required?.includes(key) ? '✓' : '-'}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}` }}>{val.description || '-'}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}` }}><code>{val.default !== undefined ? String(val.default) : '-'}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        {schema.description && (
          <p className="mt-5 text-xl text-neutral-500">{schema.description}</p>
        )}
      </div>
    );
  };

  // 渲染输出
  const renderOutput = () => {
    const schema = actor.outputSchema as Record<string, any> | undefined;
    const outputProps = schema?.properties;
    if (!outputProps || Object.keys(outputProps).length === 0) return (
      <div className="p-12 text-center text-xl text-neutral-500">
        暂未配置输出说明
      </div>
    );
    return (
      <div>
        <p className="mb-5 text-xl text-neutral-500">
          此 Actor 的输出字段定义：
        </p>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr style={{ background: THEME.bgMuted }}>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>字段</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>类型</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${THEME.border}`, textAlign: 'left' }}>说明</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(outputProps).map(([key, val]: [string, any]) => (
              <tr key={key}>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}`, fontWeight: 600 }}>{key}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}` }}><code>{val.type || 'string'}</code></td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${THEME.border}` }}>{val.description || val.title || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="max-w-[1200px]">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3 text-xl text-neutral-500">
          <span>构建版本：</span>
          <select defaultValue="latest" className="h-[30px] rounded-md border border-neutral-200 px-3 font-sans text-xl">
            <option>v{actor.version || 1} / latest</option>
          </select>
        </div>
        <div className="flex gap-1.5">
          <button className={cn(switchBtnCls, tab === 'readme' ? 'border-neutral-200 bg-white text-neutral-900' : 'border-transparent bg-neutral-100 text-neutral-500')} onClick={() => setTab('readme')}>说明</button>
          <button className={cn(switchBtnCls, tab === 'changelog' ? 'border-neutral-200 bg-white text-neutral-900' : 'border-transparent bg-neutral-100 text-neutral-500')} onClick={() => setTab('changelog')}>变更日志</button>
          <button className={cn(switchBtnCls, tab === 'input' ? 'border-neutral-200 bg-white text-neutral-900' : 'border-transparent bg-neutral-100 text-neutral-500')} onClick={() => setTab('input')}>输入</button>
          <button className={cn(switchBtnCls, tab === 'output' ? 'border-neutral-200 bg-white text-neutral-900' : 'border-transparent bg-neutral-100 text-neutral-500')} onClick={() => setTab('output')}>输出</button>
        </div>
      </div>

      {tab === 'readme' && renderReadme()}
      {tab === 'changelog' && renderChangelog()}
      {tab === 'input' && renderInput()}
      {tab === 'output' && renderOutput()}
    </div>
  );
}
