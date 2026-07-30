'use client';

/**
 * Apify Issues Tab — antd v6 重构
 * 演示数据：基于已注册 Actor 自动生成的问题列表
 */

import { Table, Tag, Typography, Alert, Empty } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';

const { Text, Link } = Typography;

type Issue = {
  id: string
  actorId: string
  actorName: string
  title: string
  status: string
  severity: string
  createdAt: string
}

const SEVERITY_COLORS: Record<string, string> = {
  high: 'red',
  medium: 'orange',
  low: 'blue',
};

const STATUS_COLORS: Record<string, string> = {
  open: 'red',
  resolved: 'green',
  closed: 'default',
};

export default function IssuesTab() {
  const navigate = useNavigate();
  const [issues, setIssues] = useState<Issue[]>([]);

  useEffect(() => {
    fetch('/api/actors?limit=10')
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0) {
          setIssues((j.data?.items || []).slice(0, 5).map((a: { id: string; name: string }, i: number) => ({
            id: `${a.id}-${i}`,
            actorId: a.id,
            actorName: a.name,
            title: [
              'Timeout after 60s for large datasets',
              'Memory spike on inputs > 1MB',
              'Failed to parse JSON from response',
              'Missing input field validation',
              'Rate limit on external API',
            ][i % 5],
            status: ['open', 'open', 'resolved', 'open', 'closed'][i % 5],
            severity: ['high', 'medium', 'low', 'medium', 'low'][i % 5],
            createdAt: new Date(Date.now() - i * 86400000).toISOString(),
          })));
        }
      })
      .catch(() => {});
  }, []);

  const columns: ColumnsType<Issue> = [
    {
      title: '问题',
      dataIndex: 'title',
      key: 'title',
      width: '50%',
      render: (title: string, record: Issue) => (
        <a onClick={() => navigate(`/apify/actors/${record.actorId}/issues`)} style={{ fontWeight: 500 }}>
          {title}
        </a>
      ),
    },
    {
      title: '严重程度',
      dataIndex: 'severity',
      key: 'severity',
      width: 100,
      render: (s: string) => <Tag color={SEVERITY_COLORS[s] || 'default'}>{s}</Tag>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (s: string) => <Tag color={STATUS_COLORS[s] || 'default'}>{s}</Tag>,
    },
    {
      title: '执行器',
      dataIndex: 'actorName',
      key: 'actorName',
      render: (name: string, record: Issue) => (
        <Link onClick={() => navigate(`/apify/actors/${record.actorId}`)}>{name}</Link>
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (t: string) => (
        <Text type="secondary">
          {new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16)}
        </Text>
      ),
    },
  ];

  return (
    <div>
      <Alert
        message="演示数据：基于已注册 Actor 自动生成的问题列表"
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
      />

      <Table<Issue>
        rowKey="id"
        columns={columns}
        dataSource={issues}
        scroll={{ x: 700 }}
        pagination={false}
        locale={{ emptyText: <Empty description="Loading issues..." /> }}
        size="middle"
        onRow={(record) => ({
          style: { cursor: 'pointer' },
          onClick: () => navigate(`/apify/actors/${record.actorId}/issues`),
        })}
      />
    </div>
  );
}
