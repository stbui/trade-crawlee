'use client';

/**
 * Apify Request Queue 详情页 — antd v6
 *
 * 状态统计 + 柱状图 + 请求列表
 */

import { Bar } from '@ant-design/charts';
import {
  ArrowLeftOutlined, DeleteOutlined, UnorderedListOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  App, Card, Typography, Button, Space, Tag, Row, Col,
  Table, Empty, Result,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';

import { Page, StatCard, TableSkeleton } from '@/components';
import { apiFetch } from '@/lib/api-client';

const { Text, Title } = Typography;

/** 格式化时间 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return dayjs(t).format('YYYY-MM-DD HH:mm');
}

interface QueueRequest {
  id: string;
  url: string;
  method?: string;
  status: string;
  retryCount?: number;
  maxRetries?: number;
  createdAt?: string;
}

export default function RequestQueueDetailPage() {
  const { storageId: id } = useParams<{ storageId: string }>();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  const [items, setItems] = useState<QueueRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({ total: 0, pending: 0, handled: 0, failed: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // 加载数据（服务端分页）
  const loadData = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    const offset = (page - 1) * pageSize;
    apiFetch<{ items?: QueueRequest[]; total?: number }>(`/v2/request-queues/${id}/requests?offset=${offset}&limit=${pageSize}`)
      .then(d => {
        setItems(d?.items || []);
        setTotal(d?.total || 0);
        // v2 requests 端点无 pending/handled/failed 统计，从队列详情补充
        apiFetch<any>(`/v2/request-queues/${id}`).then((q) => {
          setStats({ total: d?.total || 0, pending: q?.pendingRequestCount || 0, handled: q?.handledRequestCount || 0, failed: 0 });
        }).catch(() => {});
        setStats({ total: d?.total || 0, pending: 0, handled: 0, failed: 0 });
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message || '网络请求失败，请稍后重试');
        setLoading(false);
      });
  }, [id, page, pageSize]);

  useEffect(() => { loadData(); }, [loadData]);

  // 统计（使用 API 返回的全量计数，非当前页统计）
  // stats 在 loadData 中由 setStats 更新

  /**
   * 状态语义图：颜色为状态语义色（等待=warning / 已处理=success / 失败=error），
   * 与统计卡片保持同一映射；身份由 x 轴标签 + 顶部计数标签双重编码，非颜色单独编码。
   */
  const STATUS_COLORS: Record<string, string> = {
    等待中: '#faad14',
    已处理: 'var(--color-success)',
    失败: '#ff4d4f',
  };

  const chartData = useMemo(() => [
    { status: '等待中', count: stats.pending },
    { status: '已处理', count: stats.handled },
    { status: '失败', count: stats.failed },
  ].filter(d => d.count > 0), [stats.handled, stats.pending, stats.failed]);

  // 删除 queue
  const handleDelete = useCallback(() => {
    if (!id) return;
    modal.confirm({
      title: '删除请求队列',
      content: '删除后所有数据将永久丢失，此操作不可撤销。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await apiFetch(`/v2/request-queues/${id}`, { method: 'DELETE' });
          message.success('已删除');
          navigate('/apify/storage/queues');
        } catch { /* apiFetch 已提示错误 */ }
      },
    });
  }, [id, message, modal, navigate]);

  const columns: ColumnsType<QueueRequest> = [
    {
      title: 'URL',
      dataIndex: 'url',
      key: 'url',
      ellipsis: true,
      render: (url: string) => (
        <Text code className="text-xs">{url}</Text>
      ),
    },
    {
      title: '方法',
      dataIndex: 'method',
      key: 'method',
      width: 80,
      render: (m: string) => <Tag>{m || 'GET'}</Tag>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: string) => {
        const colorMap: Record<string, string> = {
          pending: 'orange',
          handled: 'green',
          failed: 'red',
          processing: 'blue',
        };
        return <Tag color={colorMap[status] || 'default'}>{status || 'pending'}</Tag>;
      },
    },
    {
      title: '重试次数',
      key: 'retries',
      width: 80,
      render: (_: unknown, r: QueueRequest) => (
        <Text>{r.retryCount || 0} / {r.maxRetries || 3}</Text>
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
  ];

  /* ---- 加载态 / 错误态 / 空态 ---- */
  if (loading) {
    return (
      <Page title={id || '请求队列'} backTo="/apify/storage/queues">
        <TableSkeleton rows={6} />
      </Page>
    );
  }
  if (error) {
    return (
      <Card variant="borderless" styles={{ body: { padding: '32px' } }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/storage/queues')} className="mb-6" />
        <Result
          status="error"
          title="加载失败"
          subTitle={error}
          extra={<Button type="primary" onClick={loadData}>重试</Button>}
        />
      </Card>
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <Page
      title={<>请求队列 {id?.slice(0, 12)}... <Tag icon={<UnorderedListOutlined />} color="cyan">默认请求队列</Tag></>}
      backTo="/apify/storage/queues"
      description={<Text code className="text-xs">{id}</Text>}
      actions={(
        <Space>
          <Button onClick={() => {
            navigator.clipboard?.writeText(`${origin}/v2/request-queues/${id}`);
            message.success('分享链接已复制');
          }}>
            分享
          </Button>
          <Button onClick={() => window.open(`${origin}/v2/request-queues/${id}`, '_blank')}>
            API
          </Button>
          <Button danger icon={<DeleteOutlined />} onClick={handleDelete}>删除</Button>
        </Space>
      )}
    >
      {/* 统计卡片 */}
      <Row gutter={[12, 12]} className="mb-6">
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatCard label="总计" value={stats.total} size="2xl" color="var(--color-body)" />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatCard label="等待中" value={stats.pending} size="2xl" color={STATUS_COLORS['等待中']} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatCard label="已处理" value={stats.handled} size="2xl" color={STATUS_COLORS['已处理']} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatCard label="失败" value={stats.failed} size="2xl" color={STATUS_COLORS['失败']} />
          </Card>
        </Col>
      </Row>

      {/* 柱状图 */}
      {chartData.length > 0 && (
        <div className="mb-6">
          <Title level={5} className="mb-3">请求状态分布</Title>
          <Card size="small" styles={{ body: { padding: 16 } }}>
            <Bar
              data={chartData}
              xField="status"
              yField="count"
              colorField="status"
              height={220}
              color={({ status }: { status: string }) => STATUS_COLORS[status] || '#246dff'}
              label={{ position: 'top' }}
              legend={false}
              axis={{ y: { labelFormatter: (v: number) => v.toLocaleString() } }}
            />
          </Card>
        </div>
      )}

      {/* 请求列表 */}
      <Title level={5} className="mb-3">
        请求列表（{total}）
      </Title>
      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table<QueueRequest>
          rowKey={(r, i) => r.id || `req-${i}`}
          columns={columns}
          dataSource={items}
          pagination={{
            current: page,
            pageSize,
            total,
            showQuickJumper: true,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p, ps) => {
              setPage(p);
              if (ps !== pageSize) setPageSize(ps);
            },
          }}
          scroll={{ x: 'max-content' }}
          size="small"
          locale={{ emptyText: <Empty description="暂无请求" /> }}
        />
      </Card>
    </Page>
  );
}

