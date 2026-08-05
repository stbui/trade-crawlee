'use client';

/**
 * CrawlersListPage — 爬虫列表页（整站采集独立实体）
 */

import { App, Button, Card, Empty, Space, Table, Tag, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined, GlobalOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Page } from '@/components';
import { authHeaders } from '@/lib/api-client';
import type { Crawler } from '@/types';

const { Text } = Typography;

export default function CrawlersListPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [crawlers, setCrawlers] = useState<Crawler[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/v2/crawlers', { headers: authHeaders() });
      const j = await r.json();
      if (j?.data) setCrawlers(j.data.items || []);
      else message.error(j?.error?.message || '加载爬虫列表失败');
    } catch {
      message.error('请求失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (c: Crawler) => {
    try {
      const r = await fetch(`/v2/crawlers/${c.id}`, { method: 'DELETE', headers: authHeaders() });
      const j = await r.json();
      if (j?.data) {
        message.success('已删除');
        load();
      } else {
        message.error(j?.error?.message || '删除失败');
      }
    } catch {
      message.error('请求失败');
    }
  };

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (name: string, r: Crawler) => (
        <a onClick={() => navigate(`/apify/crawlers/${r.id}/config`)} style={{ fontWeight: 500 }}>
          <GlobalOutlined style={{ marginRight: 6 }} />
          {name}
        </a>
      ),
    },
    { title: '描述', dataIndex: 'description', ellipsis: true, render: (d: string) => d || '—' },
    {
      title: '起始 URL',
      dataIndex: 'startUrls',
      ellipsis: true,
      render: (u: string[]) => <Text ellipsis style={{ maxWidth: 320 }}>{u?.join('、') || '—'}</Text>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (s: string) => <Tag color={s === 'active' ? 'green' : 'default'}>{s}</Tag>,
    },
    { title: '运行次数', dataIndex: 'totalRuns', width: 90 },
    {
      title: '最近运行',
      dataIndex: 'lastRunAt',
      width: 170,
      render: (t: string, r: Crawler) =>
        t ? (
          <>
            <Tag color={r.lastRunStatus === 'succeeded' ? 'green' : r.lastRunStatus === 'failed' ? 'red' : 'blue'}>
              {r.lastRunStatus}
            </Tag>
            {new Date(t).toLocaleString()}
          </>
        ) : '—',
    },
    {
      title: '操作',
      width: 150,
      render: (_: unknown, r: Crawler) => (
        <Space size={4}>
          <Button size="small" type="link" onClick={() => navigate(`/apify/crawlers/${r.id}/config`)}>
            配置
          </Button>
          <Button size="small" type="link" onClick={() => navigate(`/apify/crawlers/${r.id}/runs`)}>
            运行记录
          </Button>
          <Button size="small" type="link" danger onClick={() => handleDelete(r)}>
            删除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Page
      title="爬虫"
      description="整站采集：从起始 URL 出发遍历目标站点、保存 HTML 快照、按 parseRules 离线抽取结构化数据"
      actions={(
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/crawlers/new')}>
            新建爬虫
          </Button>
        </Space>
      )}
    >
      <Card size="small">
        {crawlers.length === 0 && !loading ? (
          <Empty description="暂无爬虫，点击右上角「新建爬虫」开始整站采集" style={{ padding: 60 }} />
        ) : (
          <Table<Crawler>
            rowKey="id"
            size="small"
            loading={loading}
            columns={columns}
            dataSource={crawlers}
            pagination={false}
          />
        )}
      </Card>
    </Page>
  );
}
