'use client';

/** Apify 仪表盘 — 展示最近活动、执行器、运行记录 */

import { useList } from '@refinedev/core';
import { Button } from 'antd';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router';

import {
  getStatusConf, StrokeIcon, ICONS, Page, CardSection, StatusChip, CardGridSkeleton, EmptyState,
} from '@/components';
import { cn } from '@/components/lib/cn';
import { TABLE_TH, TABLE_TD, TABLE_TD_MUTED, LINK_PRIMARY, CARD_PADDED } from '@/components/lib/styles';
import PageLoader from '@/components/page-loader';
import type { Run, Actor } from '@/types';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { result: runsResult, query: runsQuery } = useList({ resource: 'runs', pagination: { mode: 'off' } });
  const { result: actorsResult, query: actorsQuery } = useList({ resource: 'actors', pagination: { mode: 'off' } });

  const loading = runsQuery?.isLoading || actorsQuery?.isLoading;

  const allRuns = useMemo(() => {
    const runs = (runsResult?.data ?? []) as Run[];
    return runs.slice(0, 5);
  }, [runsResult]);

  const suggestedActors = useMemo(() => {
    const actors = (actorsResult?.data ?? []) as Actor[];
    return actors.slice(0, 4);
  }, [actorsResult]);

  const recentViewed = useMemo(() => {
    const items: { t: string; s: string; h: string }[] = [];
    if (allRuns.length > 0) {
      items.push({ t: `${allRuns[0].id?.slice(0, 16)  }…`, s: `运行 · ${allRuns[0].status}`, h: `/apify/actors/runs/${allRuns[0].id}` });
    }
    if (suggestedActors.length > 0) {
      items.push({ t: suggestedActors[0].name, s: 'Actor', h: `/apify/actors/${suggestedActors[0].id}` });
    }
    return items;
  }, [allRuns, suggestedActors]);

  const [rt, setRt] = useState('recent');

  /** 运行状态对应的样式配置 */
  const STATUS_STYLE: Record<string, { cls: string; icon: keyof typeof ICONS }> = {
    succeeded: { cls: 'bg-success-bg text-success', icon: 'check' },
    failed: { cls: 'bg-failed-bg text-failed', icon: 'cross' },
    running: { cls: 'bg-running-bg text-running', icon: 'refresh' },
    pending: { cls: 'bg-pending-bg text-pending', icon: 'loading' },
    aborted: { cls: 'bg-bg-muted text-muted', icon: 'cross' },
    timeout: { cls: 'bg-failed-bg text-failed', icon: 'cross' },
  };
  const getStatusStyle = (status: string) =>
    STATUS_STYLE[status.toLowerCase()] || { cls: 'bg-chip text-muted', icon: 'cross' as const };

  if (loading) return <CardGridSkeleton />;

  return (
    <Page
      title="仪表盘"
      actions={(
        <Button
          type="primary"
          size="middle"
          iconPlacement="end"
          icon={<StrokeIcon d={ICONS.chevronDown} />}
          // TODO: 接入创建流程（当前无 onClick handler）
        >
          创建
        </Button>
      )}
    >
        {/* 最近查看 + API 令牌 */}
        <div className="mb-10 grid grid-cols-2 gap-10 max-[900px]:grid-cols-1">
          <CardSection title="最近查看">
            <div className="px-6 py-5">
              {recentViewed.length === 0 ? (
                <EmptyState className="py-8">暂无最近活动</EmptyState>
              ) : recentViewed.map((r, i) => (
                <a key={i} href="#" onClick={e => { e.preventDefault(); navigate(r.h); }} className="flex cursor-pointer items-center justify-between border-b border-line py-4 text-body! no-underline! hover:text-primary! last:border-b-0">
                  <div className="flex min-w-0 flex-1 items-center">
                    <div className="mr-4 flex size-9 shrink-0 items-center justify-center rounded-lg bg-chip text-muted"><StrokeIcon d={ICONS.storage} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base font-medium">{r.t}</div>
                      <div className="text-sm text-muted">{r.s}</div>
                    </div>
                  </div>
                  <StrokeIcon d={ICONS.chevronRight} />
                </a>
              ))}
            </div>
          </CardSection>

          <CardSection title="API 令牌" actions={(
            <div className="flex gap-2">
                <Button type="text" size="middle" title="创建" icon={<StrokeIcon d={ICONS.plus} />} />
                <Button type="text" size="middle" title="查看全部" onClick={() => navigate('/apify/settings/integrations')} icon={<StrokeIcon d={ICONS.chevronRight} />} />
              </div>
            )}
          >
            <div className="px-6 py-5">
              <div className="flex items-center justify-between py-3">
                <span className="text-base font-medium">注册时创建的默认 API 令牌。</span>
                <div className="flex gap-2">
                  <Button type="text" size="middle" icon={<StrokeIcon d={ICONS.copy} />} />
                  <Button type="text" size="middle" icon={<StrokeIcon d={ICONS.edit} />} />
                </div>
              </div>
            </div>
          </CardSection>
        </div>

        {/* 全部执行器 */}
        <section className="mb-10">
          <div className="section-title">
            <div className="text-lg font-semibold">全部执行器</div>
            <a href="#" onClick={e => { e.preventDefault(); navigate('/apify/actors'); }} className={LINK_PRIMARY}>
              查看全部
            </a>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
            {suggestedActors.length === 0 ? (
              <EmptyState className="py-8">暂无执行器</EmptyState>
            ) : suggestedActors.map(a => (
              <a
                key={a.id}
                href="#"
                onClick={e => { e.preventDefault(); navigate(`/apify/actors/${a.id}`); }}
                className={cn(CARD_PADDED, 'flex cursor-pointer flex-col gap-4 text-body! no-underline! hover:border-primary')}
              >
                <div className="flex items-center gap-4">
                  {a.icon ? (
                    <img src={a.icon} alt={a.name} className="size-10 shrink-0 rounded-lg bg-chip" />
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-chip text-lg text-muted">
                      {a.name?.charAt(0)}
                    </div>
                  )}
                  <div>
                    <div className="text-base font-semibold">{a.name}</div>
                    <div className="text-sm text-muted">{a.category || '未分类'}</div>
                  </div>
                </div>
                <p className="m-0 line-clamp-2 text-sm leading-6 text-muted">{a.description || '暂无描述'}</p>
                <div className="flex items-center gap-4 text-sm text-muted">
                  <span>{a.totalRuns || 0} 次运行</span>
                </div>
              </a>
            ))}
          </div>
        </section>

        {/* 运行记录 */}
        <section className="mb-10">
          <div className="section-title">
            <div className="text-lg font-semibold">运行记录</div>
            <a href="#" onClick={e => { e.preventDefault(); navigate('/apify/actors/runs'); }} className={LINK_PRIMARY}>
              查看全部运行记录
            </a>
          </div>
          <div className="mb-5 flex border-b border-line">
            <button
              onClick={() => setRt('recent')}
              className={cn(
                'mb-[-1px] cursor-pointer border-0 border-b-2 bg-transparent px-5 py-3 text-sm',
                rt === 'recent'
                  ? 'border-body font-semibold text-body'
                  : 'border-transparent font-medium text-muted hover:text-body',
              )}
            >
              最近
            </button>
            <button
              onClick={() => setRt('scheduled')}
              className={cn(
                'mb-[-1px] cursor-pointer border-0 border-b-2 bg-transparent px-5 py-3 text-sm',
                rt === 'scheduled'
                  ? 'border-body font-semibold text-body'
                  : 'border-transparent font-medium text-muted hover:text-body',
              )}
            >
              定时
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            {allRuns.length === 0 ? (
              <EmptyState className="py-8">暂无运行记录</EmptyState>
            ) : (
              <table className="w-full border-separate [&>tbody>tr]:transition-colors [&>tbody>tr:hover>td]:bg-hover">
                <thead>
                  <tr>
                    <th className={TABLE_TH}>状态</th>
                    <th className={TABLE_TH}>执行器</th>
                    <th className={TABLE_TH}>任务</th>
                    <th className={TABLE_TH}>结果</th>
                    <th className={TABLE_TH}>开始时间</th>
                    <th className={TABLE_TH}>耗时</th>
                  </tr>
                </thead>
                <tbody>
                  {allRuns.map(r => {
                    const sc = getStatusConf(r.status);
                    const ss = getStatusStyle(r.status);
                    return (
                      <tr key={r.id}>
                        <td className={TABLE_TD}>
                          <StatusChip label={(<><StrokeIcon d={ICONS[ss.icon]} size={12} /> {sc.label}</>)} className={ss.cls} />
                        </td>
                        <td className={TABLE_TD}>
                          <div className="flex items-center gap-4">
                            <div className="flex size-8 items-center justify-center rounded-md bg-chip text-sm text-muted">{(r.actorName || r.actorId || '?').charAt(0)}</div>
                            <div>
                              <a href="#" onClick={e => { e.preventDefault(); navigate(`/apify/actors/${r.actorId}`); }} className={LINK_PRIMARY}>
                                {r.actorName || r.actorId}
                              </a>
                              <div className="text-sm text-muted">{(r as { origin?: string }).origin || r.triggerType}</div>
                            </div>
                          </div>
                        </td>
                        <td className={TABLE_TD_MUTED}>—</td>
                        <td className={TABLE_TD_MUTED}>{r.itemsCount ?? '—'}</td>
                        <td className={TABLE_TD_MUTED}>
                          <div>
                            <div>{r.startedAt ? new Date(r.startedAt).toLocaleDateString('sv-SE') : '—'}</div>
                            <div>{r.startedAt ? new Date(r.startedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : ''}</div>
                          </div>
                        </td>
                        <td className={TABLE_TD_MUTED}>{r.durationMs ? `${Math.round(r.durationMs / 1000)}s` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
    </Page>
  );
}
