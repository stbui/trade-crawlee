'use client';

/** Apify Proxy Groups — 代理分组管理 */

import { Table, Tag, Empty, Spin } from 'antd';
import type { ColumnsType } from 'antd/es/table';

import { useList } from '@refinedev/core';
import type { Proxy } from '@/types';

export default function ProxyGroupsPage() {
  const { query: q, result: r } = useList({ resource: 'proxies', pagination: { mode: 'off' } });
  const proxies = (r?.data ?? []) as Proxy[];
  const loading = q?.isLoading ?? false;

  const columns: ColumnsType<Proxy> = [
    { title: '代理名称', dataIndex: 'name', key: 'name', width: 180, render: (v: string) => <strong>{v}</strong> },
    { title: '类型', dataIndex: 'type', key: 'type', width: 120 },
    { title: '主机', dataIndex: 'host', key: 'host', width: 200 },
    { title: '端口', dataIndex: 'port', key: 'port', width: 100 },
    { title: '国家', dataIndex: 'country', key: 'country', width: 100, render: (v: string) => v || '—' },
    {
      title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (v: string) => (
        <Tag color={v === 'active' ? 'success' : 'default'}>
          {v === 'active' ? '活跃' : '停用'}
        </Tag>
      ),
    },
  ];

  if (loading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center' }}>
        <Spin tip="加载中…" />
      </div>
    );
  }

  return (
    <div style={{ paddingTop: '2.4rem' }}>
      <Table<Proxy>
        columns={columns}
        dataSource={proxies}
        rowKey={r => r.id}
        pagination={false}
        locale={{ emptyText: <Empty description="暂无代理分组" /> }}
        size="middle"
      />
    </div>
  );
}
