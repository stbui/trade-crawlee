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
    <div className="p-6 max-w-[900px]">
      <div className="text-sm font-semibold mb-2" style={{ color: theme.text }}>选择模板</div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-2 mb-8">
        {TEMPLATES.map(t => (
          <div
            key={t.type}
            onClick={() => setNewType(t.type)}
            className="p-5 rounded-lg cursor-pointer"
            style={{
              border: `2px solid ${newType === t.type ? theme.primary : theme.border}`,
              background: newType === t.type ? '#f0f5ff' : theme.bg,
              transition: 'all 0.12s',
            }}
          >
            <div className="text-[2rem] mb-1">{t.icon}</div>
            <div className="font-semibold text-sm mb-0.5" style={{ color: theme.text }}>{t.label}</div>
            <div className="text-xs leading-normal" style={{ color: theme.textMuted }}>{t.desc}</div>
          </div>
        ))}
      </div>

      <div className="text-sm font-semibold mb-4" style={{ color: theme.text }}>基本信息</div>
      <div className="grid gap-5 max-w-[500px]">
        <div>
          <label className="block mb-1 font-medium text-sm" style={{ color: theme.text }}>名称</label>
          <input
            className="h-9 px-3 border rounded-md text-sm w-full box-border font-sans outline-none"
            style={{ border: `1px solid ${theme.border}`, color: theme.text }}
            placeholder="输入执行器名称"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            autoFocus
          />
        </div>
        <div>
          <label className="block mb-1 font-medium text-sm" style={{ color: theme.text }}>描述 (可选)</label>
          <textarea
            className="h-[70px] px-3 py-2 border rounded-md text-sm w-full box-border font-sans outline-none resize-y"
            style={{ border: `1px solid ${theme.border}`, color: theme.text }}
            placeholder="执行器功能描述..."
            value={newDesc}
            onChange={e => setNewDesc(e.target.value)}
          />
        </div>
        <button
          onClick={handleCreate}
          disabled={creating || !newName.trim()}
          className="inline-flex items-center justify-center mt-1 w-fit border border-solid border-transparent text-white text-base leading-[2.286rem] font-medium h-8 px-3 rounded-md cursor-pointer"
          style={{
            background: theme.primary,
            opacity: creating || !newName.trim() ? 0.6 : 1,
          }}
        >
          {creating ? '创建中…' : '创建执行器'}
        </button>
      </div>
    </div>
  );
}
