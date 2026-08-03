'use client';

/**
 * ActorsListPage — 执行器列表页（tab 容器）
 * 表格/数据/书签/筛选/批量操作内聚在 list.tsx 的 ActorListTable；问题 Tab 在 IssuesTab.tsx。
 */

import { Button, Space } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { Page } from '@/components';
import type { PageTab } from '@/components';

import { ActorListTable } from './list';
import IssuesTab from './IssuesTab';

const TAB_ITEMS: PageTab[] = [
  { key: 'recently-used', label: '最近使用与收藏' },
  { key: 'issues', label: '问题' },
];

export default function ActorsListPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('recently-used');

  return (
    <Page
      title="执行器"
      actions={(
        <Space>
          <Button onClick={() => navigate('/apify/store')}>前往商店</Button>
          <Button type="primary" onClick={() => navigate('/apify/actors/new')}>新建执行器</Button>
          <Button>API</Button>
        </Space>
      )}
      tabs={TAB_ITEMS}
      activeTab={tab}
      onTabChange={setTab}
    >
      {tab === 'issues' ? <IssuesTab /> : <ActorListTable />}
    </Page>
  );
}
