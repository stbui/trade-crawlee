'use client';

/**
 * Actor Information 页 — 1:1 复刻官方
 * 完整 Markdown 渲染 + TOC + 多 Tab 切换（说明/变更日志/输入/输出）
 */

import { useOne } from '@refinedev/core';
import { useState, useEffect } from 'react';
import { useParams } from 'react-router';

import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

import { Container, Controls, VersionSelect, SwitchGroup, SwitchBtn,
  ContentArea, TOCNav, TOCList, TOCLink, MarkdownBody,
  ChangelogCard, ChangelogVersion, ChangelogMeta,
  STYLED_C } from './information/styled';
import { mdToHtml } from './information/utils';
import type { Tab } from './information/utils';
export default function ActorInformationPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const [tab, setTab] = useState<Tab>('readme');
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

  if (loading || !actor) return <PageLoader />;

  // 渲染说明（README）
  const renderReadme = () => {
    const source = actor.description || `# ${actor.name}\n暂无描述。`;
    const { html, toc } = mdToHtml(source);

    return (
      <ContentArea>
        <TOCNav>
          <div style={{ fontSize: '1.1rem', fontWeight: 600, color: STYLED_C.textMuted, marginBottom: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            目录
          </div>
          {toc.length > 0 ? (
            <TOCList>
              {toc.map((item, i) => (
                <TOCLink key={i} $depth={item.depth} onClick={() => {
                  document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
                }}>
                  {item.text}
                </TOCLink>
              ))}
            </TOCList>
          ) : (
            <div style={{ fontSize: '1.2rem', color: STYLED_C.textMuted }}>无目录</div>
          )}
        </TOCNav>
        <MarkdownBody dangerouslySetInnerHTML={{ __html: html }} />
      </ContentArea>
    );
  };

  // 渲染变更日志
  const renderChangelog = () => {
    if (versionsLoading) return <PageLoader />;
    if (versions.length === 0) return (
      <div style={{ padding: '3rem', textAlign: 'center', color: STYLED_C.textMuted, fontSize: '1.4rem' }}>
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
            <ChangelogCard key={v.id || i}>
              <ChangelogVersion>v{v.version}</ChangelogVersion>
              <ChangelogMeta>
                {v.created_at ? new Date(v.created_at).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : ''}
                {v.change_note ? ` · ${v.change_note}` : ''}
              </ChangelogMeta>
              {inputFields.length > 0 && (
                <div className="text-xs text-[#999] mt-1">
                  输入字段: {inputFields.join(', ').slice(0, 200)}
                </div>
              )}
            </ChangelogCard>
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
      <div style={{ padding: '3rem', textAlign: 'center', color: STYLED_C.textMuted, fontSize: '1.4rem' }}>
        暂未配置输入 Schema
      </div>
    );
    return (
      <div>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr style={{ background: STYLED_C.bgMuted }}>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>字段</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>类型</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>必填</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>描述</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>默认值</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(props).map(([key, val]: [string, any]) => (
              <tr key={key}>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}`, fontWeight: 600 }}>{key}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}` }}><code>{val.type || '-'}</code></td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}` }}>{schema.required?.includes(key) ? '✓' : '-'}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}` }}>{val.description || '-'}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}` }}><code>{val.default !== undefined ? String(val.default) : '-'}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        {schema.description && (
          <p style={{ marginTop: '1.2rem', fontSize: '1.3rem', color: STYLED_C.textMuted }}>{schema.description}</p>
        )}
      </div>
    );
  };

  // 渲染输出
  const renderOutput = () => {
    const schema = actor.outputSchema as Record<string, any> | undefined;
    const outputProps = schema?.properties;
    if (!outputProps || Object.keys(outputProps).length === 0) return (
      <div style={{ padding: '3rem', textAlign: 'center', color: STYLED_C.textMuted, fontSize: '1.4rem' }}>
        暂未配置输出说明
      </div>
    );
    return (
      <div>
        <p style={{ fontSize: '1.3rem', color: STYLED_C.textMuted, marginBottom: '1.2rem' }}>
          此 Actor 的输出字段定义：
        </p>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr style={{ background: STYLED_C.bgMuted }}>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>字段</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>类型</th>
              <th style={{ padding: '0.8rem 1rem', border: `1px solid ${STYLED_C.border}`, textAlign: 'left' }}>说明</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(outputProps).map(([key, val]: [string, any]) => (
              <tr key={key}>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}`, fontWeight: 600 }}>{key}</td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}` }}><code>{val.type || 'string'}</code></td>
                <td style={{ padding: '0.6rem 1rem', border: `1px solid ${STYLED_C.border}` }}>{val.description || val.title || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <Container>
      <Controls>
        <VersionSelect>
          <span>构建版本：</span>
          <select defaultValue="latest">
            <option>v{actor.version || 1} / latest</option>
          </select>
        </VersionSelect>
        <SwitchGroup>
          <SwitchBtn $active={tab === 'readme'} onClick={() => setTab('readme')}>说明</SwitchBtn>
          <SwitchBtn $active={tab === 'changelog'} onClick={() => setTab('changelog')}>变更日志</SwitchBtn>
          <SwitchBtn $active={tab === 'input'} onClick={() => setTab('input')}>输入</SwitchBtn>
          <SwitchBtn $active={tab === 'output'} onClick={() => setTab('output')}>输出</SwitchBtn>
        </SwitchGroup>
      </Controls>

      {tab === 'readme' && renderReadme()}
      {tab === 'changelog' && renderChangelog()}
      {tab === 'input' && renderInput()}
      {tab === 'output' && renderOutput()}
    </Container>
  );
}
