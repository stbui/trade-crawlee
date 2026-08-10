'use client';

/**
 * URL Frontier 状态页（整站采集 — 模块 A 队列）
 *
 * 只读视图：URL 队列状态统计 + 筛选表格 + 失败批量重试。
 * 数据来自 /v2/crawlers/:crawlerId/{urls,stats} 与 /v2/crawlers/:crawlerId/urls/requeue。
 */

import { App, Button, Card, Col, Empty, Row, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { ReloadOutlined, RedoOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { apiFetchSilent } from '@/lib/api-client';
import { api } from "@/utils/resource";
import { fmtDateTime } from '@/utils/format';

const { Text } = Typography;

interface UrlItem {
  id: string;
  url: string;
  category?: string;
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
      const [u, s] = await Promise.all([
        apiFetchSilent<{ items: UrlItem[]; total: number }>(`${api.crawlerUrls(crawlerId)}?offset=${page * 50}&limit=50${st ? `&status=${st}` : ''}`),
        apiFetchSilent<Record<string, any>>(api.crawlerStats(crawlerId)),
      ]);
      if (u) {
        setUrls(u.items || []);
        setTotal(u.total || 0);
      } else {
        message.error('加载 URL 队列失败');
      }
      if (s) setStats(s);
    } catch {
      message.error('请求失败');
    } finally {
      setLoading(false);
    }
  }, [crawlerId, message]);

  useEffect(() => {
    load(0);
  }, [load]);

  const [requeueLoading, setRequeueLoading] = useState(false);
  const requeueFailed = async () => {
    if (!crawlerId || requeueLoading) return;
    setRequeueLoading(true);
    try {
      const data = await apiFetchSilent<{ requeued: number }>(api.crawlerRequeue(crawlerId), { method: 'POST' });
      if (data) {
        message.success(`已重试 ${data.requeued} 个失败 URL`);
        load(0, status);
      } else {
        message.error('重试失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setRequeueLoading(false);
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
      title: '分类',
      dataIndex: 'category',
      width: 180,
      render: (c: string) => (c ? <Tag color="blue">{c}</Tag> : <Text type="secondary">—</Text>),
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
    {
      title: '错误',
      dataIndex: 'error',
      width: 200,
      ellipsis: true,
      render: (e: string) => (e ? <Tooltip title={e}><Text ellipsis>{e}</Text></Tooltip> : '—'),
    },
    {
      title: '上次抓取',
      dataIndex: 'lastFetchedAt',
      width: 160,
      render: (t: string) => (t ? fmtDateTime(t) : '—'),
    },
    {
      title: '下次抓取',
      dataIndex: 'nextFetchAt',
      width: 170,
      render: (t: string, r: UrlItem) => {
        // 已到重试上限的 failed 行不会再被抓取，显示 — 而非未来时间
        if (r.status === 'failed' && r.retryCount >= r.maxRetries) {
          return <Text type="secondary">—</Text>;
        }
        if (t) return fmtDateTime(t);
        // 无排期时间：按状态语义化显示（"立即"会误导为马上抓取）
        if (r.status === 'fetched') return <Text type="secondary">不重抓</Text>;
        if (r.status === 'queued') return '下次运行';
        return <Text type="secondary">—</Text>;
      },
    },
  ];

  if (!crawlerId) return <Empty />;
  const urlStats = stats?.urls || {};

  const statCards = [
    { label: '待抓取', value: urlStats.queued ?? 0, color: '#1677ff', filterStatus: 'queued' },
    { label: '抓取中', value: urlStats.processing ?? 0, color: '#fa8c16', filterStatus: 'processing' },
    { label: '已抓取', value: urlStats.fetched ?? 0, color: '#52c41a', filterStatus: 'fetched' },
    { label: '失败', value: urlStats.failed ?? 0, color: '#ff4d4f', filterStatus: 'failed' },
    { label: '跳过', value: urlStats.skipped ?? 0, color: undefined, filterStatus: 'skipped' },
    { label: '总计', value: urlStats.total ?? 0, color: undefined },
  ];

  return (
    <div className="overflow-auto p-6">
      <Row gutter={16} style={{ marginBottom: 16 }}>
        {statCards.map((c) => (
          <Col span={4} key={c.label}>
            <Card
              size="small"
              className={c.filterStatus ? 'cursor-pointer transition-shadow hover:shadow-md' : undefined}
              onClick={c.filterStatus ? () => {
                setStatus(c.filterStatus);
                setOffset(0);
                load(0, c.filterStatus);
              } : undefined}
            >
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
            <Button icon={<RedoOutlined />} onClick={requeueFailed} loading={requeueLoading} disabled={(urlStats.failed ?? 0) === 0}>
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
