'use client';

/**
 * Actor Source 页 — Crawlee 代码编辑器
 */

import { useOne, useList, useInvalidate } from '@refinedev/core';
import { App } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';

import PageLayout from '@/components/page-layout';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

import CodeEditor from './Editor';
import { EditorBox } from './styled';
import Toolbar from './Toolbar';

/* ================================================================
   主组件
   ================================================================ */

export default function ActorSourcePage() {
  const { message } = App.useApp();
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading, refetch: refreshActor } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const notFound = !actor && !loading;
  const { query: _buildsQ } = useList({ resource: `actors/${actorId}/builds`, pagination: { mode: 'off' } });
  const refreshBuilds = _buildsQ?.refetch ?? (() => {});

  // 编辑器状态
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [buildStatus, setBuildStatus] = useState<'idle'|'building'|'success'|'error'>('idle');

  const DEFAULT_CODE = `/**
 * 网页采集器模板
 * 使用原生 fetch + 正则解析，无外部依赖
 */

const { startUrls } = context.input;
const targetUrl = (startUrls && startUrls[0]) || 'https://example.com';

const res = await fetch(targetUrl, {
  headers: { 'User-Agent': 'Mozilla/5.0' },
});
const html = await res.text();

// 提取标题
const titleMatch = html.match(/<title>([^<]+)<\\/title>/i);
const title = titleMatch ? titleMatch[1].trim() : '(无标题)';

// 输出到数据集
await context.run.pushData({
  url: targetUrl,
  title,
  scrapedAt: new Date().toISOString(),
});

return { success: true, title };
`;

  // 从磁盘文件加载源代码
  useEffect(() => {
    if (!actorId) return;
    fetch(`/api/actors/${actorId}/workspace?action=file&path=src%2Fmain.js`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0) setCode(j.data?.content || DEFAULT_CODE);
      })
      .catch(() => setCode(DEFAULT_CODE));
  }, [actorId]);

  // 保存文件
  const handleSave = useCallback(async () => {
    if (!actorId) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/actors/${actorId}/workspace?path=src%2Fmain.js`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: code }),
      });
      const j = await r.json();
      if (j.error_code === 0) { message.success('已保存'); refreshActor(); }
      else message.error(j.msg || '保存失败');
    } catch { message.error('保存失败'); }
    finally { setSaving(false); }
  }, [actorId, code]);

  // 构建
  const handleBuild = async () => {
    if (!actorId) return;
    setBuildStatus('building');
    try {
      const r = await fetch(`/api/actors/${actorId}/builds`, { method: 'POST' });
      const j = await r.json();
      if (j.error_code === 0) {
        setBuildStatus('success');
        refreshActor(); refreshBuilds();
        if (j.data.success) message.success(`构建成功 (v${j.data.version})`);
        else message.warning(`构建未通过: ${j.data.error || '语法错误'}`);
      } else { setBuildStatus('error'); message.error(j.msg || '构建失败'); }
    } catch { setBuildStatus('error'); message.error('请求失败'); }
  };

  // 运行
  const handleRun = async () => {
    try {
      const r = await fetch(`/api/actors/${actorId}/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const j = await r.json();
      if (j.error_code === 0) {
        message.success('已启动运行');
        invalidate({ resource: 'runs', invalidates: ['list'] });
        navigate(`/apify/actors/${actorId}/run#log`);
      } else message.error(j.msg || '启动失败');
    } catch { message.error('请求失败'); }
  };

  if (loading) return <PageLayout><PageLoader /></PageLayout>;
  if (notFound) return (
    <PageLayout>
      <div style={{ padding: 80, textAlign: 'center' }}>
        <h2>Actor 不存在</h2>
        <p style={{ color: '#999' }}>ID: {actorId}</p>
      </div>
    </PageLayout>
  );
  if (!actor) return <PageLoader />;

  return (
    <>
      <Toolbar
        onSave={handleSave}
        onBuild={handleBuild}
        onRun={handleRun}
        saving={saving}
        building={buildStatus === 'building'}
      />
      <EditorBox>
        <CodeEditor
          value={code}
          onChange={setCode}
          language="javascript"
          onSave={handleSave}
        />
      </EditorBox>
    </>
  );
}
