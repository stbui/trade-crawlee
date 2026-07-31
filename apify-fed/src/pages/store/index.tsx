'use client';

/** Apify Store 页面 — Actor 市场 */

import { SearchOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useList, useCustomMutation } from '@refinedev/core';
import { App } from 'antd';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { Page , CardGridSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

const BADGE_COLORS: Record<string, string> = {
  scraper: '#246dff', crawler: '#22b455', api: '#d48806',
  automation: '#722ed1', custom: '#999',
};

const CATEGORY_LABELS: Record<string, string> = {
  All: '全部', scraper: '爬虫', crawler: '抓取',
  api: 'API', automation: '自动化', custom: '自定义',
};

/** 搜索防抖 Hook */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function StorePage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { query: __q, result: __r } = useList<Actor>({ resource: 'actors', pagination: { mode: 'off' } });
  const { isLoading } = __q ?? {};
  const actors = (__r?.data ?? []) as Actor[];
  const loading = isLoading ?? false;

  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState('updated');
  const [runLoading, setRunLoading] = useState(false);

  const debouncedSearch = useDebouncedValue(search, 300);

  const { mutateAsync: runActor } = useCustomMutation();

  const categories = useMemo(() => {
    const s = new Set<string>();
    actors.forEach(a => { if (a.category) s.add(a.category); });
    return ['All', ...Array.from(s).sort()];
  }, [actors]);

  const filtered = useMemo(() => {
    const r = actors.filter(a => {
      if (cat !== 'All' && a.category !== cat) return false;
      if (debouncedSearch && !a.name.toLowerCase().includes(debouncedSearch.toLowerCase())) return false;
      return true;
    });
    switch (sort) {
      case 'runs': r.sort((a, b) => (b.totalRuns || 0) - (a.totalRuns || 0)); break;
      case 'name': r.sort((a, b) => (a.name || '').localeCompare(b.name || '')); break;
      default: r.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()); break;
    }
    return r;
  }, [actors, cat, debouncedSearch, sort]);

  const handleQuickRun = useCallback(async (actor: Actor) => {
    setRunLoading(true);
    try {
      const result = await runActor({ url: `/actors/${actor.id}/runs`, method: 'post', values: { input: {} } });
      const runId = (result?.data as any)?.runId as string | undefined;
      if (runId) {
        message.success(`已启动: ${actor.name}`);
        setTimeout(() => navigate(`/apify/actors/runs/${runId}#log`), 600);
      }
    } catch { message.error('启动失败'); }
    finally { setRunLoading(false); }
  }, [runActor, navigate]);

  if (loading) return <CardGridSkeleton />;

  return (
    <Page
      title="执行器市场"
      description="浏览和运行可用的执行器，用于网页抓取、数据提取和自动化。"
      toolbar={(
        <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <SearchOutlined className="absolute left-[10px] top-[9px] z-[1] text-neutral-400" />
            <input
              placeholder="搜索执行器..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="h-9 w-[260px] rounded-lg border border-neutral-200 bg-neutral-100 pl-9 pr-3 text-xl outline-none placeholder:text-neutral-400 focus:border-primary focus:bg-white"
            />
          </div>
          {categories.map(c => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={cn(
                'h-8 cursor-pointer whitespace-nowrap rounded-md border px-3.5 text-xl font-medium',
                cat === c
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'border-neutral-200 bg-neutral-100 text-neutral-900 hover:border-primary',
              )}
            >
              {CATEGORY_LABELS[c] || c}
            </button>
          ))}
        </div>
        <select value={sort} onChange={e => setSort(e.target.value)} className="h-8 cursor-pointer rounded-md border border-neutral-200 bg-neutral-100 px-2 text-xl">
          <option value="updated">最近更新</option>
          <option value="runs">最多运行</option>
          <option value="name">名称 A-Z</option>
        </select>
      </div>
      )}
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-5">
        {filtered.length === 0 ? (
          <div className="col-span-full p-16 text-center text-xl text-neutral-500">
            {search ? '没有匹配的执行器' : '暂无可用执行器'}
          </div>
        ) : filtered.map(a => (
          <div key={a.id} onClick={() => navigate(`/apify/actors/${a.id}`)} className="flex cursor-pointer flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-6 transition-all duration-150 hover:border-primary hover:shadow-[0_2px_8px_rgba(36,109,255,0.06)]">
            <div className="flex items-start gap-4">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl text-3xl text-white" style={{ background: BADGE_COLORS[a.category] || '#999' }}>
                {a.name?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-2xl font-semibold">{a.name}</div>
                <div className="text-lg text-neutral-500">{a.id?.slice(0, 16)}…</div>
              </div>
            </div>

            <p className="m-0 line-clamp-2 text-lg leading-normal text-neutral-500">{a.description || '暂无描述'}</p>

            <div className="mt-auto flex items-center justify-between border-t border-neutral-200 pt-3">
              <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                {a.totalRuns > 0 && <span>▶ {a.totalRuns} 次</span>}
                <span>v{a.version || 1}</span>
              </div>
              <span className="text-xs text-neutral-500">{a.sourceType || 'script'}</span>
            </div>

            <button
              onClick={e => { e.stopPropagation(); handleQuickRun(a); }}
              disabled={runLoading}
              className="mt-1 flex h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 bg-primary text-xl font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PlayCircleOutlined /> {runLoading ? '启动中…' : '试运行'}
            </button>
          </div>
        ))}
      </div>
    </Page>
  );
}
