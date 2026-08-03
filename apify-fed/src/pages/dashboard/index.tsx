'use client';

/** Apify 仪表盘 — 快捷入口 + API 令牌 + 执行器/运行记录卡片（自包含组件在 actor-list/list-all.tsx 与 runs/list2.tsx） */

import { Button, Card, List, Space, Flex } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { StrokeIcon, ICONS, Page } from '@/components';
import { cn } from '@/components/lib/cn';
import { LINK_PRIMARY } from '@/components/lib/styles';

import { DashboardActorCards } from '../actor-list/list-all';
import { DashboardRunsTable } from '../runs/list2';

/** 最近查看快捷入口 */
const QUICK_LINKS = [
  { t: '最近运行记录', s: '查看全部运行', h: '/apify/actors/runs', icon: ICONS.runs },
  { t: '我的执行器', s: '管理执行器', h: '/apify/actors', icon: ICONS.actors },
];

/** 运行记录 Tab 按钮样式 */
const RUN_TAB_BTN = 'cursor-pointer border-0 border-b-2 bg-transparent px-3 py-1.5 text-sm';

export default function DashboardPage() {
  const navigate = useNavigate();
  const [runTab, setRunTab] = useState('recent');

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
        <Card size="small" title="最近查看">
          <List
            dataSource={QUICK_LINKS}
            renderItem={(item) => (
              <List.Item
                className="cursor-pointer px-1 transition-colors hover:bg-hover"
                onClick={() => navigate(item.h)}
              >
                <Flex align="center" gap={12} className="w-full">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-chip text-muted">
                    <StrokeIcon d={item.icon} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{item.t}</div>
                    <div className="text-sm text-muted">{item.s}</div>
                  </div>
                  <StrokeIcon d={ICONS.chevronRight} className="text-subtle" />
                </Flex>
              </List.Item>
            )}
          />
        </Card>

        <Card
          size="small"
          title="API 令牌"
          extra={(
            <Space size={4}>
              <Button type="text" size="small" title="创建" icon={<StrokeIcon d={ICONS.plus} />} />
              <Button type="text" size="small" title="查看全部" onClick={() => navigate('/apify/settings/integrations')} icon={<StrokeIcon d={ICONS.chevronRight} />} />
            </Space>
          )}
        >
          <Flex align="center" justify="space-between" className="py-3">
            <span className="text-base font-medium">注册时创建的默认 API 令牌。</span>
            <Space size={4}>
              <Button type="text" size="middle" icon={<StrokeIcon d={ICONS.copy} />} />
              <Button type="text" size="middle" icon={<StrokeIcon d={ICONS.edit} />} />
            </Space>
          </Flex>
        </Card>
      </div>

      <section className="mb-10">
        <div className="section-title">
          <div className="text-lg font-semibold">全部执行器</div>
          <a href="#" onClick={e => { e.preventDefault(); navigate('/apify/actors'); }} className={LINK_PRIMARY}>
            查看全部
          </a>
        </div>

        {/* 全部执行器（自包含组件） */}
        <DashboardActorCards /></section>

      {/* 运行记录 */}
      <section className="mb-10">
        <div className="mb-5 flex items-center gap-6 border-b border-line">
          <div className="text-lg font-semibold">运行记录</div>
          <div className="flex">
            <button
              onClick={() => setRunTab('recent')}
              className={cn(
                RUN_TAB_BTN,
                runTab === 'recent'
                  ? 'border-body font-semibold text-body'
                  : 'border-transparent font-medium text-muted hover:text-body',
              )}
            >
              最近
            </button>
            <button
              onClick={() => setRunTab('scheduled')}
              className={cn(
                RUN_TAB_BTN,
                runTab === 'scheduled'
                  ? 'border-body font-semibold text-body'
                  : 'border-transparent font-medium text-muted hover:text-body',
              )}
            >
              定时
            </button>
          </div>
          <a href="#" onClick={e => { e.preventDefault(); navigate('/apify/actors/runs'); }} className={cn(LINK_PRIMARY, 'ml-auto')}>
            查看全部运行记录
          </a>
        </div>
        <DashboardRunsTable tab={runTab} onTabChange={setRunTab} />
      </section>
    </Page>
  );
}
