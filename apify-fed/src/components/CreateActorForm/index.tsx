'use client';

/**
 * 创建执行器表单 — 从 actor-detail.tsx 提取
 * 提供模板选择 + 基本信息填写
 */

import { App } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { THEME } from '..';

interface CreateActorFormProps {
  /** 创建成功后跳转 */
  onCreated?: (actorId: string) => void
}

const TEMPLATES = [
  { type: 'script', label: 'Script (通用)', icon: '📜', desc: '自定义 JavaScript 脚本，适合 API 调用、数据聚合等场景' },
  { type: 'list-detail', label: '列表+详情采集', icon: '📋', desc: '配置驱动列表→详情采集，先采列表页，再跟进链接采详情页，无需编码' },
  { type: 'html', label: 'HTML (页面采集)', icon: '📄', desc: '配置驱动的 HTML 页面采集器，支持 CSS/XPath 提取和翻页，无需编码' },
  { type: 'http', label: 'HTTP (API采集)', icon: '🌐', desc: '配置驱动的 HTTP API 采集器，支持 JSONPath 提取、翻页、认证，无需编码' },
  { type: 'crawlee', label: 'Crawlee (爬虫)', icon: '🕷', desc: '使用 Crawlee 框架构建网页爬虫，自动管理请求队列和并发' },
  { type: 'browser', label: 'Browser (浏览器)', icon: '🖥', desc: '配置驱动的浏览器自动化，支持步骤式操作，实验性功能' },
  { type: 'puppeteer', label: 'Puppeteer', icon: '🤖', desc: '使用 Puppeteer 无头浏览器渲染 JavaScript 页面' },
  { type: 'cheerio', label: 'Cheerio (轻量)', icon: '⚡', desc: '轻量 HTML 解析，无需浏览器，适合静态页面' },
];

const theme = THEME;

const CODE_TEMPLATES: Record<string, string> = {
  script: 'const { url } = context.input;\nconst targetUrl = url || \'https://example.com\';\nconst res = await fetch(targetUrl);\nconst body = await res.text();\nconst match = body.match(/<title>([^<]+)<\\/title>/i);\nreturn { success: true, title: match ? match[1].trim() : \'(无标题)\' };',
  crawlee: 'import { CheerioCrawler } from \'crawlee\';\n\nconst { startUrls } = context.input;\nconst crawler = new CheerioCrawler({ maxRequestsPerCrawl: 10, async requestHandler({ request, $, log }) { const title = $(\'title\').text(); await context.run.pushData({ url: request.url, title }); } });\nawait crawler.run(startUrls || [\'https://example.com\']);\nreturn { success: true };',
  html: '',
  http: '',
  browser: '',
  puppeteer: '',
  cheerio: '',
};

export default function CreateActorForm({ onCreated }: CreateActorFormProps) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newType, setNewType] = useState('script');
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const r = await fetch('/api/actors', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          sourceType: newType,
          sourceCode: CODE_TEMPLATES[newType] || '',
        }),
      });
      const j = await r.json();
      if (j.error_code === 0) {
        message.success('创建成功');
        onCreated?.(j.data.id);
        navigate(`/apify/actors/${j.data.id}/source`);
      } else {
        message.error(j.msg || '创建失败');
        setCreating(false);
      }
    } catch {
      message.error('请求失败');
      setCreating(false);
    }
  };

  return (
    <div style={{ padding: '2.4rem', maxWidth: 900 }}>
      <div style={{ fontSize: '1.4rem', fontWeight: 600, marginBottom: '0.8rem', color: theme.text }}>选择模板</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.8rem', marginBottom: '2rem' }}>
        {TEMPLATES.map(t => (
          <div
            key={t.type}
            onClick={() => setNewType(t.type)}
            style={{
              padding: '1.2rem',
              border: `2px solid ${newType === t.type ? theme.primary : theme.border}`,
              borderRadius: 8,
              cursor: 'pointer',
              background: newType === t.type ? '#f0f5ff' : theme.bg,
              transition: 'all 0.12s',
            }}
          >
            <div style={{ fontSize: '2rem', marginBottom: '0.4rem' }}>{t.icon}</div>
            <div style={{ fontWeight: 600, fontSize: '1.3rem', color: theme.text, marginBottom: '0.2rem' }}>{t.label}</div>
            <div style={{ fontSize: '1.2rem', color: theme.textMuted, lineHeight: 1.4 }}>{t.desc}</div>
          </div>
        ))}
      </div>

      <div style={{ fontSize: '1.4rem', fontWeight: 600, marginBottom: '1rem', color: theme.text }}>基本信息</div>
      <div style={{ display: 'grid', gap: '1.2rem', maxWidth: 500 }}>
        <div>
          <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 500, fontSize: '1.371rem', color: theme.text }}>名称</label>
          <input
            style={{ height: 36, padding: '0 12px', border: `1px solid ${theme.border}`, borderRadius: 6, fontSize: '1.4rem', width: '100%', boxSizing: 'border-box', fontFamily: 'Inter,sans-serif', color: theme.text, outline: 'none' }}
            placeholder="输入执行器名称"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            autoFocus
          />
        </div>
        <div>
          <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 500, fontSize: '1.371rem', color: theme.text }}>描述 (可选)</label>
          <textarea
            style={{ height: 70, padding: '0.8rem 12px', border: `1px solid ${theme.border}`, borderRadius: 6, fontSize: '1.4rem', width: '100%', boxSizing: 'border-box', fontFamily: 'Inter,sans-serif', color: theme.text, outline: 'none', resize: 'vertical' }}
            placeholder="执行器功能描述..."
            value={newDesc}
            onChange={e => setNewDesc(e.target.value)}
          />
        </div>
        <button
          onClick={handleCreate}
          disabled={creating || !newName.trim()}
          style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            marginTop: '0.4rem', width: 'fit-content',
            border: '1px solid transparent', color: '#fff', background: theme.primary,
            fontSize: '1.6rem', lineHeight: '2.286rem', fontWeight: 500,
            height: 32, padding: '0 12px', borderRadius: 6, cursor: 'pointer',
            opacity: creating || !newName.trim() ? 0.6 : 1,
          }}
        >
          {creating ? '创建中…' : '创建执行器'}
        </button>
      </div>
    </div>
  );
}
