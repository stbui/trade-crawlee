'use client';

/**
 * Actor Source 页 — Crawlee 代码编辑器
 */

import { useOne, useList, useInvalidate } from '@refinedev/core';
import { App, Button, Empty } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useParams, useNavigate, useBlocker } from 'react-router';

import PageLoader from '@/components/page-loader';
import AiChatPanel from '@/components/AiChatPanel';
import { authHeaders } from '@/lib/api-client';
import type { Actor } from '@/types';

import CodeEditor from './Editor';
import Toolbar from './Toolbar';
import SiteConfigPanel from './SiteConfigPanel';

/* ================================================================
   主组件
   ================================================================ */

export default function ActorSourcePage() {
  const { message, modal } = App.useApp();
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading, isError, refetch: refreshActor } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const loadFailed = !!isError && !loading;
  const notFound = !actor && !loading && !loadFailed;
  const { query: _buildsQ } = useList({ resource: `actors/${actorId}/builds`, pagination: { mode: 'off' }, queryOptions: { enabled: !!actorId } });
  const refreshBuilds = _buildsQ?.refetch ?? (() => {});

  // 编辑器状态
  const [code, setCode] = useState('');
  // 已保存到磁盘的代码 — code !== savedCode 即存在未保存修改
  const [savedCode, setSavedCode] = useState('');
  const dirty = code !== savedCode;
  const [saving, setSaving] = useState(false);
  const [buildStatus, setBuildStatus] = useState<'idle'|'building'|'success'|'error'>('idle');
  // AI 助手面板
  const [aiOpen, setAiOpen] = useState(false);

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
    let cancelled = false;
    fetch(`/v2/acts/${actorId}/source-files?action=file&path=src%2Fmain.js`, { headers: authHeaders() })
      .then(r => r.json())
      .then(j => {
        if (cancelled) return;
        // 文件不存在时后端返回空字符串，回退到默认模板，避免空白编辑器
        const content = j && j.data !== undefined ? (j.data?.content || '') : '';
        const initial = content || DEFAULT_CODE;
        setCode(initial);
        setSavedCode(initial);
        if (!(j && j.data !== undefined)) message.error(j?.error?.message || '读取源代码失败');
      })
      .catch(() => {
        if (cancelled) return;
        setCode(DEFAULT_CODE);
        setSavedCode(DEFAULT_CODE);
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorId]);

  // 保存文件；silent 模式用于「运行/构建」前的自动保存，不弹成功提示
  const saveFile = useCallback(async (opts?: { silent?: boolean }): Promise<boolean> => {
    if (!actorId) return false;
    setSaving(true);
    try {
      const r = await fetch(`/v2/acts/${actorId}/source-files?path=src%2Fmain.js`, {
        method: 'PUT', headers: authHeaders(),
        body: JSON.stringify({ content: code }),
      });
      const j = await r.json();
      if (j && j.data !== undefined) {
        // flushSync: 保存成功后再跳转（运行页）时，dirty 必须已失效，否则 useBlocker 会误拦
        flushSync(() => setSavedCode(code));
        if (!opts?.silent) message.success('已保存');
        refreshActor();
        return true;
      }
      if (!opts?.silent) message.error(j.msg || '保存失败');
      return false;
    } catch {
      if (!opts?.silent) message.error('保存失败');
      return false;
    } finally {
      setSaving(false);
    }
  }, [actorId, code]);

  const handleSave = useCallback(() => saveFile(), [saveFile]);

  // 构建 — 有未保存修改时先自动保存
  const handleBuild = async () => {
    if (!actorId) return;
    if (dirty && !(await saveFile({ silent: true }))) return;
    setBuildStatus('building');
    try {
      const r = await fetch(`/v2/acts/${actorId}/builds`, { method: 'POST', headers: authHeaders() });
      const j = await r.json();
      if (j && j.data !== undefined) {
        setBuildStatus('success');
        refreshActor(); refreshBuilds();
        if (j.data.success) message.success(`构建成功 (v${j.data.version})`);
        else message.warning(`构建未通过: ${j.data.error || '语法错误'}`);
      } else { setBuildStatus('error'); message.error(j.msg || '构建失败'); }
    } catch { setBuildStatus('error'); message.error('请求失败'); }
  };

  // 应用 AI 生成的代码到编辑器（不自动保存，由用户点击保存写入文件）；
  // 若同时返回了 inputSchema，同步到 DB 与工作区 .actor/input_schema.json
  const handleApplyCode = useCallback(async (newCode: string, schema?: Record<string, unknown>) => {
    setCode(newCode);
    if (schema && Object.keys(schema).length > 0) {
      try {
        await Promise.all([
          fetch(`/v2/acts/${actorId}`, {
            method: 'PUT', headers: authHeaders(),
            body: JSON.stringify({ inputSchema: schema }),
          }),
          fetch(`/v2/acts/${actorId}/source-files?path=.actor%2Finput_schema.json`, {
            method: 'PUT', headers: authHeaders(),
            body: JSON.stringify({ content: JSON.stringify(schema, null, 2) }),
          }),
        ]);
        message.success('代码已应用，输入 Schema 已同步');
        refreshActor();
      } catch {
        message.success('代码已应用（Schema 同步失败，请手动保存）');
      }
      return;
    }
    message.success('代码已应用到编辑器，点击保存写入文件');
  }, [actorId, refreshActor]);

  // 最后运行记录 — 有则跳转运行详情页，无则提示
  const handleShowLastRun = async () => {
    if (!actorId) return;
    try {
      const r = await fetch(`/v2/acts/${actorId}/runs?offset=0&limit=1`, { headers: authHeaders() });
      const j = await r.json();
      const run = j?.data?.items?.[0];
      if (run?.id) navigate(`/apify/actors/${actorId}/runs/${run.id}`);
      else message.info('暂无运行记录');
    } catch {
      message.error('获取运行记录失败');
    }
  };

  // 运行 — 有未保存修改时先自动保存
  const handleRun = async () => {
    if (!actorId) return;
    if (dirty && !(await saveFile({ silent: true }))) return;
    try {
      const r = await fetch(`/v2/acts/${actorId}/runs`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({}) });
      const j = await r.json();
      if (j && j.data !== undefined) {
        message.success('已启动运行');
        invalidate({ resource: 'runs', invalidates: ['list'] });
        navigate(`/apify/actors/${actorId}/run#log`);
      } else message.error(j.msg || '启动失败');
    } catch { message.error('请求失败'); }
  };

  // 未保存修改时拦截离开（切换 tab / 跳转其他页面）
  const blocker = useBlocker(dirty && !saving);
  useEffect(() => {
    if (blocker?.state !== 'blocked') return;
    modal.confirm({
      title: '有未保存的代码',
      content: '离开页面将丢失未保存的修改，是否放弃修改并离开？',
      okText: '放弃修改并离开',
      cancelText: '留在本页',
      onOk: () => blocker.proceed?.(),
      onCancel: () => blocker.reset?.(),
    });
  }, [blocker, modal]);

  // 关闭/刷新浏览器窗口的兜底提示
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  if (loading) return <PageLoader />;
  if (loadFailed) return (
    <Empty description="Actor 加载失败" style={{ padding: 80 }}>
      <Button type="primary" onClick={() => refreshActor()}>重试</Button>
    </Empty>
  );
  if (notFound) return (
    <>
      <div style={{ padding: 80, textAlign: 'center' }}>
        <h2>Actor 不存在</h2>
        <p style={{ color: '#999' }}>ID: {actorId}</p>
      </div>
    </>
  );
  if (!actor) return <PageLoader />;

  // 整站采集（mode: site）→ 站点配置面板；其余模式保持代码编辑器不变
  if ((actor.httpTemplate as Record<string, any> | null)?.mode === 'site') {
    return <SiteConfigPanel actor={actor} onSaved={refreshActor} />;
  }

  return (
    <>
      <Toolbar
        onSave={handleSave}
        onBuild={handleBuild}
        onRun={handleRun}
        saving={saving}
        building={buildStatus === 'building'}
        dirty={dirty}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen(v => !v)}
        onShowLastRun={handleShowLastRun}
      />
      <div className="flex flex-1 overflow-hidden bg-surface">
        <CodeEditor
          value={code}
          onChange={setCode}
          language="javascript"
          onSave={handleSave}
        />
        <AiChatPanel
          open={aiOpen}
          onToggle={() => setAiOpen(v => !v)}
          currentCode={code}
          inputSchema={actor?.inputSchema || {}}
          onApplyCode={handleApplyCode}
        />
      </div>
    </>
  );
}
