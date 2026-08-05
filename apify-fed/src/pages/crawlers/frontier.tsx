'use client';

/**
 * URL Frontier 状态页（整站采集 — 模块 A 队列）
 *
 * 只读视图：URL 队列状态统计 + 筛选表格 + 失败批量重试。
 * 数据来自 /v2/crawlers/:crawlerId/{urls,stats} 与 /v2/crawlers/:crawlerId/urls/requeue。
 */

import { App, Button, Card, Col, Empty, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { ReloadOutlined, RedoOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { authHeaders } from '@/lib/api-client';

const { Text } = Typography;

interface UrlItem {
  id: string;
  url: string;
  status: string;
  depth: number;
  retryCount: number;
  maxRetries: number;
  error: string;
  lastFetchedAt: string;
  nextFetchAt: string;
  discoveredAt: string;
}

const STATUS_COLOR: Record<string, string> = {
  queued: 'blue',
  processing: 'orange',
  fetched: 'green',
  failed: 'red',
  skipped: 'default',
};

export default function CrawlerFrontierPage() {
  const { message } = App.useApp();
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const [loading, setLoading] = useState(false);
  const [urls, setUrls] = useState<UrlItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<string | undefined>();
  const [stats, setStats] = useState<Record<string, any> | null>(null);

  const load = useCallback(async (page: number, st?: string) => {
    if (!crawlerId) return;
    setLoading(true);
    try {
      const [urlRes, statsRes] = await Promise.all([
        fetch(`/v2/crawlers/${crawlerId}/urls?offset=${page * 50}&limit=50${st ? `&status=${st}` : ''}`, { headers: authHeaders() }),
        fetch(`/v2/crawlers/${crawlerId}/stats`, { headers: authHeaders() }),
      ]);
      const u = await urlRes.json();
      const s = await statsRes.json();
      if (u?.data) {
        setUrls(u.data.items || []);
        setTotal(u.data.total || 0);
      } else {
        message.error(u?.error?.message || '加载 URL 队列失败');
      }
      if (s?.data) setStats(s.data);
    } catch {
      message.error('请求失败');
    } finally {
      setLoading(false);
    }
  }, [crawlerId, message]);

  useEffect(() => {
    load(0);
  }, [load]);

  const requeueFailed = async () => {
    if (!crawlerId) return;
    try {
      const r = await fetch(`/v2/crawlers/${crawlerId}/urls/requeue`, { method: 'POST', headers: authHeaders() });
      const j = await r.json();
      if (j?.data) {
        message.success(`已重试 ${j.data.requeued} 个失败 URL`);
        load(0, status);
      } else {
        message.error(j?.error?.message || '重试失败');
      }
    } catch {
      message.error('请求失败');
    }
  };

  const columns = [
    {
      title: 'URL',
      dataIndex: 'url',
      ellipsis: true,
      render: (url: string) => <Text ellipsis style={{ maxWidth: 460 }}>{url}</Text>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (s: string) => <Tag color={STATUS_COLOR[s] || 'default'}>{s}</Tag>,
    },
    { title: '深度', dataIndex: 'depth', width: 60 },
    {
      title: '重试',
      width: 80,
      render: (_: unknown, r: UrlItem) => `${r.retryCount}/${r.maxRetries}`,
    },
    { title: '错误', dataIndex: 'error', width: 200, ellipsis: true, render: (e: string) => e || '—' },
    {
      title: '上次抓取',
      dataIndex: 'lastFetchedAt',
      width: 160,
      render: (t: string) => (t ? new Date(t).toLocaleString() : '—'),
    },
    {
      title: '下次抓取',
      dataIndex: 'nextFetchAt',
      width: 160,
      render: (t: string) => (t ? new Date(t).toLocaleString() : '立即'),
    },
  ];

  if (!crawlerId) return <Empty />;
  const urlStats = stats?.urls || {};

  const statCards = [
    { label: '待抓取', value: urlStats.queued ?? 0, color: '#1677ff' },
    { label: '抓取中', value: urlStats.processing ?? 0, color: '#fa8c16' },
    { label: '已抓取', value: urlStats.fetched ?? 0, color: '#52c41a' },
    { label: '失败', value: urlStats.failed ?? 0, color: '#ff4d4f' },
    { label: '跳过', value: urlStats.skipped ?? 0, color: undefined },
    { label: '总计', value: urlStats.total ?? 0, color: undefined },
  ];

  return (
    <div className="overflow-auto p-6">
      <Row gutter={16} style={{ marginBottom: 16 }}>
        {statCards.map((c) => (
          <Col span={4} key={c.label}>
            <Card size="small">
              <Text type="secondary">{c.label}</Text>
              <div style={{ fontSize: 22, fontWeight: 600, color: c.color }}>{c.value}</div>
            </Card>
          </Col>
        ))}
      </Row>

      <Card
        size="small"
        title="URL 队列"
        extra={
          <Space>
            <Select
              allowClear
              placeholder="状态筛选"
              style={{ width: 130 }}
              value={status}
              onChange={(v) => {
                setStatus(v);
                setOffset(0);
                load(0, v);
              }}
              options={['queued', 'processing', 'fetched', 'failed', 'skipped'].map((s) => ({ value: s, label: s }))}
            />
            <Button icon={<RedoOutlined />} onClick={requeueFailed} disabled={(urlStats.failed ?? 0) === 0}>
              重试失败 URL
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => load(Math.floor(offset / 50), status)}>
              刷新
            </Button>
          </Space>
        }
      >
        <Table<UrlItem>
          rowKey="id"
          size="small"
          loading={loading}
          columns={columns}
          dataSource={urls}
          pagination={{
            current: Math.floor(offset / 50) + 1,
            pageSize: 50,
            total,
            showSizeChanger: false,
            onChange: (page) => {
              setOffset((page - 1) * 50);
              load(page - 1, status);
            },
          }}
        />
      </Card>
    </div>
  );
}
