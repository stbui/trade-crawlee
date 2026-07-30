'use client';

/** Apify 仪表盘 — 展示最近活动、执行器、运行记录 */

import { useList } from '@refinedev/core';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router';

import {
  THEME, getStatusConf, StrokeIcon, ICONS, CellLink,
  PageHeader, PageHeaderMain, PageHeaderTopRow, PageHeaderHeading,
  BtnSecondary, BtnGhost,
} from '@/components';
import PageLoader from '@/components/page-loader';
import type { Run, Actor } from '@/types';

import {
  Page, Content, Row, Card, CardHead, CardBody,
  RVItem, RVIcon, RVText, RVTitle, RVSub,
  TokenItem, TokenActions,
  Section, SectionHead, SectionTitle,
  ActorGrid, ActorCard, ActAvatar, ActAvatarFallback, ActDesc,
  RunsTabs, RunsTab, RunsTbl, RunsTH, RunsTD,
  EmptyBox, NoActors,
  StatusBadge, ActorInfo, ActorAvatarSm, ActorMeta, RunTime,
} from './styled';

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
  const STATUS_STYLE: Record<string, { bg: string; text: string; icon: keyof typeof ICONS }> = {
    succeeded: { bg: THEME.successBg, text: THEME.successText, icon: 'check' },
    failed: { bg: THEME.failedBg, text: THEME.failedText, icon: 'cross' },
    running: { bg: THEME.runningBg, text: THEME.runningText, icon: 'refresh' },
    pending: { bg: THEME.pendingBg, text: THEME.pendingText, icon: 'loading' },
    aborted: { bg: THEME.abortedBg, text: THEME.abortedText, icon: 'cross' },
    timeout: { bg: THEME.failedBg, text: THEME.failedText, icon: 'cross' },
  };
  const getStatusStyle = (status: string) =>
    STATUS_STYLE[status.toLowerCase()] || { bg: THEME.chipBg, text: THEME.textMuted, icon: 'cross' as const };

  if (loading) return <PageLoader />;

  return (
    <Page>
      <PageHeader>
        <PageHeaderMain>
          <PageHeaderTopRow>
            <PageHeaderHeading>仪表盘</PageHeaderHeading>
            <BtnSecondary>
              创建 <StrokeIcon d={ICONS.chevronDown} />
            </BtnSecondary>
          </PageHeaderTopRow>
        </PageHeaderMain>
      </PageHeader>

      <Content>
        {/* 最近查看 + API 令牌 */}
        <Row>
          <Card>
            <CardHead>最近查看</CardHead>
            <CardBody>
              {recentViewed.length === 0 ? (
                <EmptyBox>暂无最近活动</EmptyBox>
              ) : recentViewed.map((r, i) => (
                <RVItem key={i} href="#" onClick={e => { e.preventDefault(); navigate(r.h); }}>
                  <div style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0 }}>
                    <RVIcon><StrokeIcon d={ICONS.storage} /></RVIcon>
                    <RVText>
                      <RVTitle>{r.t}</RVTitle>
                      <RVSub>{r.s}</RVSub>
                    </RVText>
                  </div>
                  <StrokeIcon d={ICONS.chevronRight} />
                </RVItem>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHead>
              <span>API 令牌</span>
              <TokenActions>
                <BtnGhost title="创建"><StrokeIcon d={ICONS.plus} /></BtnGhost>
                <BtnGhost title="查看全部" onClick={() => navigate('/apify/settings/integrations')}>
                  <StrokeIcon d={ICONS.chevronRight} />
                </BtnGhost>
              </TokenActions>
            </CardHead>
            <CardBody>
              <TokenItem>
                <span style={{ fontSize: '1.4rem', fontWeight: 500 }}>注册时创建的默认 API 令牌。</span>
                <TokenActions>
                  <BtnGhost><StrokeIcon d={ICONS.copy} /></BtnGhost>
                  <BtnGhost><StrokeIcon d={ICONS.edit} /></BtnGhost>
                </TokenActions>
              </TokenItem>
            </CardBody>
          </Card>
        </Row>

        {/* 全部执行器 */}
        <Section>
          <SectionHead>
            <SectionTitle>全部执行器</SectionTitle>
            <CellLink href="#" onClick={e => { e.preventDefault(); navigate('/apify/actors'); }}>
              查看全部
            </CellLink>
          </SectionHead>
          <ActorGrid>
            {suggestedActors.length === 0 ? (
              <NoActors>暂无执行器</NoActors>
            ) : suggestedActors.map(a => (
              <ActorCard
                key={a.id}
                href="#"
                onClick={e => { e.preventDefault(); navigate(`/apify/actors/${a.id}`); }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  {a.icon ? (
                    <ActAvatar src={a.icon} alt={a.name} />
                  ) : (
                    <ActAvatarFallback as="div">
                      {a.name?.charAt(0)}
                    </ActAvatarFallback>
                  )}
                  <div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 600 }}>{a.name}</div>
                    <div style={{ fontSize: '1.2rem', color: THEME.textMuted }}>{a.category || '未分类'}</div>
                  </div>
                </div>
                <ActDesc>{a.description || '暂无描述'}</ActDesc>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '1.2rem', color: THEME.textMuted }}>
                  <span>{a.totalRuns || 0} 次运行</span>
                </div>
              </ActorCard>
            ))}
          </ActorGrid>
        </Section>

        {/* 运行记录 */}
        <Section>
          <SectionHead>
            <SectionTitle>运行记录</SectionTitle>
            <CellLink href="#" onClick={e => { e.preventDefault(); navigate('/apify/actors/runs'); }}>
              查看全部运行记录
            </CellLink>
          </SectionHead>
          <RunsTabs>
            <RunsTab $a={rt === 'recent'} onClick={() => setRt('recent')}>最近</RunsTab>
            <RunsTab $a={rt === 'scheduled'} onClick={() => setRt('scheduled')}>定时</RunsTab>
          </RunsTabs>
          <Card>
            {allRuns.length === 0 ? (
              <EmptyBox>暂无运行记录</EmptyBox>
            ) : (
              <RunsTbl>
                <thead>
                  <tr>
                    <RunsTH>状态</RunsTH>
                    <RunsTH>执行器</RunsTH>
                    <RunsTH>任务</RunsTH>
                    <RunsTH>结果</RunsTH>
                    <RunsTH>开始时间</RunsTH>
                    <RunsTH>耗时</RunsTH>
                  </tr>
                </thead>
                <tbody>
                  {allRuns.map(r => {
                    const sc = getStatusConf(r.status);
                    const ss = getStatusStyle(r.status);
                    return (
                      <tr key={r.id}>
                        <RunsTD>
                          <StatusBadge $bg={ss.bg} $c={ss.text}>
                            <StrokeIcon d={ICONS[ss.icon]} size={12} />
                            {sc.label}
                          </StatusBadge>
                        </RunsTD>
                        <RunsTD>
                          <ActorInfo>
                            <ActorAvatarSm>{(r.actorName || r.actorId || '?').charAt(0)}</ActorAvatarSm>
                            <div>
                              <CellLink href="#" onClick={e => { e.preventDefault(); navigate(`/apify/actors/${r.actorId}`); }}>
                                {r.actorName || r.actorId}
                              </CellLink>
                              <ActorMeta>{(r as { origin?: string }).origin || r.triggerType}</ActorMeta>
                            </div>
                          </ActorInfo>
                        </RunsTD>
                        <RunsTD className="m">—</RunsTD>
                        <RunsTD className="m">{r.itemsCount ?? '—'}</RunsTD>
                        <RunsTD className="m">
                          <RunTime>
                            <div>{r.startedAt ? new Date(r.startedAt).toLocaleDateString('sv-SE') : '—'}</div>
                            <div>{r.startedAt ? new Date(r.startedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : ''}</div>
                          </RunTime>
                        </RunsTD>
                        <RunsTD className="m">{r.durationMs ? `${Math.round(r.durationMs / 1000)}s` : '—'}</RunsTD>
                      </tr>
                    );
                  })}
                </tbody>
              </RunsTbl>
            )}
          </Card>
        </Section>
      </Content>
    </Page>
  );
}
