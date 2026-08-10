'use client';

/**
 * 爬虫存储页（详情页「存储」tab）— 该爬虫全部产物数据集
 *
 * 命名约定：default 任务 → results-<crawlerId>；其他解析任务 → results-<crawlerId>-<taskId>。
 * 任务 dataset 懒创建（首次解析时生成），未生成的在此标注。查看/导出复用存储模块详情页能力。
 */

import { App, Button, Dropdown, Space, Table, Tag, Typography } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { getToken } from '@/lib/api-client';
import { api } from '@/utils/resource';
import { get } from '../../utils/fetch';
import type { Crawler, Dataset, ParseTask } from '@/types';
import { fmtDateTime } from '@/utils/format';

const { Text } = Typography;

interface Row {
  dataset?: Dataset;
  /** 预期 dataset 名（任务 dataset 未生成时为 null） */
  name: string;
  kind: 'default' | 'task';
  taskId?: string;
  taskName?: string;
}

const EXPORT_FORMATS = [
  { key: 'csv', label: 'CSV' },
  { key: 'json', label: 'JSON' },
  { key: 'jsonl', label: 'JSONL' },
  { key: 'xlsx', label: 'XLSX' },
];

export default function CrawlerStoragePage() {
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!crawlerId) return;
      setLoading(true);
      try {
        const [c, all] = await Promise.all([
          get<Crawler>(api.crawler(crawlerId)),
          get<{ items?: Dataset[] }>(api.datasets, { query: { limit: 500 } }),
        ]);
        const prefix = `results-${crawlerId}`;
        const mine = (all.items || []).filter((d) => d.name?.startsWith(prefix));
        const byName = new Map(mine.map((d) => [d.name, d]));

        const next: Row[] = [];
        const push = (name: string, kind: 'default' | 'task', taskId?: string, taskName?: string) => {
          const dataset = byName.get(name);
          if (dataset || kind === 'task') next.push({ dataset, name, kind, taskId, taskName });
        };

        const defaultName = `${prefix}`;
        if (byName.has(defaultName)) push(defaultName, 'default');
        (c.parseTasks as ParseTask[] || []).forEach((t) =>
          push(`${prefix}-${t.id}`, 'task', t.id, t.name || t.id),
        );
        // 已生成但当前无任务引用的（如任务已删）：平铺展示
        mine.forEach((d) => {
          if (d.name !== defaultName && !next.some((r) => r.name === d.name)) {
            next.push({ dataset: d, name: d.name, kind: 'task' });
          }
        });
        setRows(next);
      } catch {
        // apiFetch 已提示
      } finally {
        setLoading(false);
      }
    })();
  }, [crawlerId]);

  const exportDataset = (id: string, fmt: string) => {
    window.open(`${api.datasetDownload(id, fmt)}&token=${getToken()}`, '_blank');
  };

  const columns = useMemo(() => [
    {
      title: '数据集',
      dataIndex: 'name',
      render: (name: string, r: Row) => (
        <Space size={6}>
          {r.kind === 'default' ? <Tag color="geekblue">default</Tag> : <Tag color="blue">{r.taskId}</Tag>}
          <Text className="font-mono" style={{ fontSize: 12 }}>{name}</Text>
        </Space>
      ),
    },
    {
      title: '任务',
      dataIndex: 'taskName',
      width: 140,
      render: (v: string, r: Row) => (r.kind === 'default' ? '默认解析' : (v || r.taskId || '—')),
    },
    {
      title: '状态',
      dataIndex: 'dataset',
      width: 90,
      render: (d?: Dataset) => (d ? <Tag color="green">已生成</Tag> : <Tag>未生成</Tag>),
    },
    {
      title: '条目数',
      dataIndex: 'dataset',
      width: 90,
      render: (d?: Dataset) => d?.itemCount ?? '—',
    },
    {
      title: '创建时间',
      dataIndex: 'dataset',
      width: 150,
      render: (d?: Dataset) => (d?.createdAt ? fmtDateTime(d.createdAt) : '—'),
    },
    {
      title: '操作',
      width: 210,
      render: (_: unknown, r: Row) =>
        r.dataset ? (
          <Space size={2}>
            <Button type="link" size="small" onClick={() => navigate(`/apify/storage/datasets/${r.dataset!.id}`)}>
              查看
            </Button>
            <Dropdown
              menu={{
                items: EXPORT_FORMATS.map((f) => ({
                  key: f.key,
                  label: f.label,
                  onClick: () => exportDataset(r.dataset!.id, f.key),
                })),
              }}
              trigger={['click']}
            >
              <Button type="text" size="small">导出 <DownOutlined /></Button>
            </Dropdown>
            <Button type="link" size="small" onClick={() => {
              navigator.clipboard?.writeText(`${window.location.origin}/v2/datasets/${r.dataset!.id}/items`);
              message.success('API 链接已复制');
            }}>
              API
            </Button>
          </Space>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>首次解析时自动创建</Text>
        ),
    },
  ], [navigate, message]);

  return (
    <div className="overflow-auto p-6">
      <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
        该爬虫的全部产物数据集：<Tag>results-&lt;crawlerId&gt;</Tag> 为「default」解析任务数据，
        其他解析任务各自写入 <Tag>results-&lt;crawlerId&gt;-&lt;taskId&gt;</Tag>。
        任务 dataset 在首次解析时自动创建；点击「查看」进入完整数据集页（字段/分页/清理/导出）。
      </Text>
      <Table<Row>
        rowKey={(r) => r.name}
        size="small"
        loading={loading}
        dataSource={rows}
        columns={columns}
        pagination={false}
        locale={{ emptyText: '暂无产物 —— 运行采集并执行解析后，数据将出现在这里。' }}
      />
    </div>
  );
}
