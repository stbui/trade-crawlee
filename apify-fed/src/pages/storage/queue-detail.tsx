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
import {
  App, Card, Typography, Button, Space, Flex, Tag, Row, Col,
  Table, Empty, Result,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import PageLoader from '@/components/page-loader';

const { Text, Title } = Typography;

/** 格式化时间 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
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
    fetch(`/api/request-queues/${id}?offset=${offset}&limit=${pageSize}`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0) {
          const d = j.data;
          setItems(d?.items || []);
          setTotal(d?.total || 0);
          setStats({ total: d?.total || 0, pending: d?.pending || 0, handled: d?.handled || 0, failed: d?.failed || 0 });
        } else {
          setError(j.msg || '加载失败');
        }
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

  // 柱状图数据
  const chartData = useMemo(() => [
    { status: 'Pending', count: stats.pending },
    { status: 'Handled', count: stats.handled },
    { status: 'Failed', count: stats.failed },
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
        const r = await fetch(`/api/request-queues/${id}`, { method: 'DELETE' });
        const j = await r.json();
        if (j.error_code === 0) {
          message.success('已删除');
          navigate('/apify/storage/queues');
        } else {
          message.error(j.msg || '删除失败');
        }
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
        <Text code style={{ fontSize: 12 }}>{url}</Text>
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
  if (loading) return <PageLoader />;
  if (error) {
    return (
      <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
        <BackButton icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/storage/queues')} />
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
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      {/* Header */}
      <Flex justify="space-between" align="flex-start" style={{ marginBottom: '1.6rem' }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/storage/queues')} type="text" />
          <div>
            <Space>
              <Title level={4} style={{ margin: 0 }}>
                请求队列 {id?.slice(0, 12)}...
              </Title>
              <Tag icon={<UnorderedListOutlined />} color="cyan">默认请求队列</Tag>
            </Space>
            <div>
              <Text code style={{ fontSize: 12 }}>{id}</Text>
            </div>
          </div>
        </Space>
        <Space>
          <Button onClick={() => {
            navigator.clipboard?.writeText(`${origin}/api/request-queues/${id}`);
            message.success('分享链接已复制');
          }}>
            分享
          </Button>
          <Button onClick={() => window.open(`${origin}/api/request-queues/${id}`, '_blank')}>
            API
          </Button>
          <Button danger icon={<DeleteOutlined />} onClick={handleDelete}>删除</Button>
        </Space>
      </Flex>

      {/* 统计卡片 */}
      <Row gutter={[12, 12]} style={{ marginBottom: '2.4rem' }}>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatLabel>总计</StatLabel>
            <StatValue>{stats.total}</StatValue>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatLabel>等待中</StatLabel>
            <StatValue style={{ color: '#d48806' }}>{stats.pending}</StatValue>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatLabel>已处理</StatLabel>
            <StatValue style={{ color: '#22b455' }}>{stats.handled}</StatValue>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <StatLabel>失败</StatLabel>
            <StatValue style={{ color: '#e03c31' }}>{stats.failed}</StatValue>
          </Card>
        </Col>
      </Row>

      {/* 柱状图 */}
      {chartData.length > 0 && (
        <ChartBlock>
          <Title level={5} style={{ marginBottom: 12 }}>请求状态分布</Title>
          <Card size="small" styles={{ body: { padding: 16 } }}>
            <Bar
              data={chartData}
              xField="status"
              yField="count"
              colorField="status"
              height={220}
              color={({ status }: { status: string }) => {
                const colors: Record<string, string> = {
                  Pending: '#d48806',
                  Handled: '#22b455',
                  Failed: '#e03c31',
                };
                return colors[status] || '#246dff';
              }}
              label={{ position: 'top' }}
              legend={false}
            />
          </Card>
        </ChartBlock>
      )}

      {/* 请求列表 */}
      <Title level={5} style={{ marginBottom: 12 }}>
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
          scroll={{ x: 800, y: 480 }}
          size="small"
          locale={{ emptyText: <Empty description="暂无请求" /> }}
        />
      </Card>
    </Card>
  );
}

// ── Styled components ──
const StatValue = styled.div`font-size:24px;font-weight:600;`;
const StatLabel = styled.span`font-size:12px;color:#999;`;
const ChartBlock = styled.div`margin-bottom:2.4rem;`;
const BackButton = styled(Button)`margin-bottom:1.6rem;`;
