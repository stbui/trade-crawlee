'use client';

/** Apify Store 页面 — Actor 市场 */

import { SearchOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useList, useCustomMutation } from '@refinedev/core';
import { message } from 'antd';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router';

import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

import {
  Page, Header, HeaderTitle, HeaderDesc,
  Bar, BarLeft, SearchInput, CatBtn, SortSelect,
  Grid, Card, CardTop, Avatar, CardInfo, CardName, CardId,
  CardDesc, CardFooter, RunBtn,
  EmptyStateMsg, SearchWrap,
  BADGE_COLORS, CATEGORY_LABELS,
} from './styled';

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

  if (loading) return <PageLoader />;

  return (
    <Page>
      <Header>
        <HeaderTitle>执行器市场</HeaderTitle>
        <HeaderDesc>浏览和运行可用的执行器，用于网页抓取、数据提取和自动化。</HeaderDesc>
      </Header>

      <Bar>
        <BarLeft>
          <SearchWrap>
            <SearchOutlined style={{ position: 'absolute', left: 10, top: 9, color: '#bbb', zIndex: 1 }} />
            <SearchInput
              placeholder="搜索执行器..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </SearchWrap>
          {categories.map(c => (
            <CatBtn key={c} $active={cat === c} onClick={() => setCat(c)}>
              {CATEGORY_LABELS[c] || c}
            </CatBtn>
          ))}
        </BarLeft>
        <SortSelect value={sort} onChange={e => setSort(e.target.value)}>
          <option value="updated">最近更新</option>
          <option value="runs">最多运行</option>
          <option value="name">名称 A-Z</option>
        </SortSelect>
      </Bar>

      <Grid>
        {filtered.length === 0 ? (
          <EmptyStateMsg>
            {search ? '没有匹配的执行器' : '暂无可用执行器'}
          </EmptyStateMsg>
        ) : filtered.map(a => (
          <Card key={a.id} onClick={() => navigate(`/apify/actors/${a.id}`)}>
            <CardTop>
              <Avatar $bg={BADGE_COLORS[a.category] || '#999'}>
                {a.name?.charAt(0)?.toUpperCase() || '?'}
              </Avatar>
              <CardInfo>
                <CardName>{a.name}</CardName>
                <CardId>{a.id?.slice(0, 16)}…</CardId>
              </CardInfo>
            </CardTop>

            <CardDesc>{a.description || '暂无描述'}</CardDesc>

            <CardFooter>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '1.2rem', color: '#999' }}>
                {a.totalRuns > 0 && <span>▶ {a.totalRuns} 次</span>}
                <span>v{a.version || 1}</span>
              </div>
              <span style={{ fontSize: '1.2rem', color: '#999' }}>{a.sourceType || 'script'}</span>
            </CardFooter>

            <RunBtn
              onClick={e => { e.stopPropagation(); handleQuickRun(a); }}
              disabled={runLoading}
            >
              <PlayCircleOutlined /> {runLoading ? '启动中…' : '试运行'}
            </RunBtn>
          </Card>
        ))}
      </Grid>
    </Page>
  );
}
