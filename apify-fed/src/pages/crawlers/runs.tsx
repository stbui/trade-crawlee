'use client';

/**
 * 爬虫运行记录页 — GET /v2/crawlers/:crawlerId/runs，点击进入全局 run 详情。
 */

import { App, Button, Card, Space, Table, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { getStatusConf } from '@/components';
import { apiFetchSilent } from '@/lib/api-client';
import { api } from "@/utils/resource";
import { fmtDateTime, fmtDuration } from '@/utils/format';

const { Text } = Typography;

interface RunItem {
  id: string;
  status: string;
  triggerType: string;
  itemsCount: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

export default function CrawlerRunsPage() {
  const { message } = App.useApp();
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [runs, setRuns] = useState<RunItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);

  const load = useCallback(async (page: number) => {
    if (!crawlerId) return;
    setLoading(true);
    try {
      const data = await apiFetchSilent<{ items: RunItem[]; total: number }>(`${api.crawlerRuns(crawlerId)}?offset=${page * 20}&limit=20`);
      if (data) {
        setRuns(data.items || []);
        setTotal(data.total || 0);
      } else {
        message.error('加载运行记录失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setLoading(false);
    }
  }, [crawlerId, message]);

  useEffect(() => {
    load(0);
  }, [load]);

  // 运行中状态轮询（5s）：整站采集通常持续数分钟到数小时，状态需实时可见
  useEffect(() => {
    if (!runs.some((r) => r.status === 'RUNNING' || r.status === 'running' || r.status === 'PENDING' || r.status === 'pending')) return;
    const timer = setInterval(() => {
      load(Math.floor(offset / 20)).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [runs, offset, load]);

  const columns = [
    {
      title: 'Run ID',
      dataIndex: 'id',
      render: (id: string) => (
        <a onClick={() => navigate(`/apify/actors/runs/${id}`)} style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {id.slice(0, 12)}…
        </a>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (s: string) => {
        const conf = getStatusConf(s);
        return <Tag color={conf.status}>{conf.label}</Tag>;
      },
    },
    { title: '触发方式', dataIndex: 'triggerType', width: 100 },
    { title: '条目数', dataIndex: 'itemsCount', width: 80 },
    {
      title: '开始时间',
      dataIndex: 'startedAt',
      width: 170,
      render: (t: string) => (t ? fmtDateTime(t) : '—'),
    },
    {
      title: '耗时',
      dataIndex: 'durationMs',
      width: 100,
      render: (d: number) => (d ? fmtDuration(d) : '—'),
    },
  ];

  return (
    <div className="overflow-auto p-6">
      <Card
        size="small"
        title={`运行记录 (${total})`}
        extra={<Button icon={<ReloadOutlined />} onClick={() => load(Math.floor(offset / 20))}>刷新</Button>}
      >
        <Table<RunItem>
          rowKey="id"
          size="small"
          loading={loading}
          columns={columns}
          dataSource={runs}
          locale={{ emptyText: <Text type="secondary">暂无运行记录</Text> }}
          pagination={{
            current: Math.floor(offset / 20) + 1,
            pageSize: 20,
            total,
            showSizeChanger: false,
            onChange: (page) => {
              setOffset((page - 1) * 20);
              load(page - 1);
            },
          }}
        />
      </Card>
    </div>
  );
}
