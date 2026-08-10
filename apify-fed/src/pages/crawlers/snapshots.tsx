'use client';

/**
 * 快照浏览页（整站采集 — 模块 A 产物）
 *
 * 只读视图：URL Frontier 状态 + 快照索引列表 + 原始 HTML 回放。
 * 数据来自 /v2/crawlers/:crawlerId/{snapshots,stats} 与 /v2/crawlers/:crawlerId/runs（解析触发）。
 */

import { Alert, App, Button, Card, Col, Empty, Modal, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { EyeOutlined, ReloadOutlined, ThunderboltOutlined, HistoryOutlined, DiffOutlined, ControlOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { apiFetchSilent, getToken } from '@/lib/api-client';
import { api } from "@/utils/resource";
import { fmtBytes, fmtDateTime } from '@/utils/format';
import type { ParseTask } from '@/types';

const { Text } = Typography;

interface SnapshotItem {
  id: string;
  url: string;
  category?: string;
  statusCode: number;
  charset: string;
  size: number;
  version: number;
  fetchedAt: string;
  parseStatus: string;
  parseTaskStatus?: string;
  parseTaskError?: string;
}

const STATUS_COLOR: Record<string, string> = {
  pending: 'orange',
  done: 'green',
  failed: 'red',
  skipped: 'default',
};

export default function CrawlerSnapshotsPage() {
  const { message } = App.useApp();
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  // URL 深链初始过滤（解析任务页计数跳转带入 ?parseStatus=&taskId=）
  const [parseStatus, setParseStatus] = useState<string | undefined>(
    () => searchParams.get('parseStatus') ?? undefined,
  );
  const [stats, setStats] = useState<Record<string, any> | null>(null);
  // 解析任务列表 + 选中任务（解析按任务手动触发）
  const [tasks, setTasks] = useState<ParseTask[]>([]);
  const [selectedTask, setSelectedTask] = useState<string | undefined>(
    () => searchParams.get('taskId') ?? undefined,
  );

  const hasRules = tasks.some((t) => t.enabled !== false && Array.isArray(t.rules) && t.rules.length > 0);

  const load = useCallback(async (page: number, status?: string, taskId?: string) => {
    if (!crawlerId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ offset: String(page * 50), limit: '50' });
      if (status) params.set('parseStatus', status);
      if (taskId) params.set('taskId', taskId);
      const [snap, st] = await Promise.all([
        apiFetchSilent<{ items: SnapshotItem[]; total: number }>(`${api.crawlerSnapshots(crawlerId)}?${params}`),
        apiFetchSilent<Record<string, any>>(api.crawlerStats(crawlerId)),
      ]);
      if (snap) {
        setSnapshots(snap.items || []);
        setTotal(snap.total || 0);
      } else {
        message.error('加载快照失败');
      }
      if (st) setStats(st);
    } catch {
      message.error('请求失败');
    } finally {
      setLoading(false);
    }
  }, [crawlerId, message]);

  // 挂载加载：URL 深链参数（?parseStatus=&taskId=）作为初始过滤；任务默认选中由下方 effect 驱动
  useEffect(() => {
    load(0, parseStatus, selectedTask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, crawlerId]);

  // 拉取 crawler 详情：解析任务列表
  useEffect(() => {
    if (!crawlerId) return;
    (async () => {
      const c = await apiFetchSilent<{ parseTasks?: ParseTask[] }>(api.crawler(crawlerId));
      if (c) {
        setTasks(Array.isArray(c.parseTasks) ? c.parseTasks : []);
      }
    })();
  }, [crawlerId]);

  // 默认选中第一个任务（解析按钮/状态统计以选中任务为准）；URL taskId 失效（任务已删）时回退
  useEffect(() => {
    if (!tasks.length) return;
    const current = selectedTask && tasks.some((t) => t.id === selectedTask) ? selectedTask : undefined;
    const next = current ?? tasks[0].id;
    if (next !== selectedTask) {
      setSelectedTask(next);
      load(0, parseStatus, next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, selectedTask, parseStatus, load]);

  const handleReload = () => load(Math.floor(offset / 50), parseStatus, selectedTask);

  // 触发离线解析：对选中任务增量（pending）/ 全量重放（历史快照）
  const [parseLoading, setParseLoading] = useState(false);
  const triggerParse = async (full: boolean) => {
    if (!crawlerId || parseLoading || !selectedTask) return;
    setParseLoading(true);
    try {
      const data = await apiFetchSilent<{ id: string }>(api.crawlerRuns(crawlerId), {
        method: 'POST',
        body: JSON.stringify({ input: { mode: 'parse', full, tasks: [selectedTask] } }),
      });
      if (data?.id) {
        const taskName = tasks.find((t) => t.id === selectedTask)?.name || selectedTask;
        message.success(full ? `已触发「${taskName}」全量重放` : `已触发「${taskName}」增量解析`);
        setTimeout(handleReload, 2000);
      } else {
        message.error('触发解析失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setParseLoading(false);
    }
  };

  const openSnapshot = (id: string) => {
    // 新窗口直链无法带 header，用 ?token= query（JwtAuthGuard 支持）
    const token = getToken();
    window.open(`${api.snapshotContent(id)}${token ? `?token=${encodeURIComponent(token)}` : ''}`, '_blank');
  };

  // 版本 Diff 对比
  const [diffModal, setDiffModal] = useState<{ base: SnapshotItem; target?: string; result?: { removed: string[]; added: string[]; changed: boolean } } | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);

  const runDiff = async () => {
    if (!diffModal?.target) return;
    setDiffLoading(true);
    try {
      const data = await apiFetchSilent<{ removed: string[]; added: string[]; changed: boolean }>(
        api.snapshotDiff(diffModal.base.id, diffModal.target),
      );
      if (data) {
        setDiffModal({ ...diffModal, result: data });
      } else {
        message.error('对比失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setDiffLoading(false);
    }
  };

  const columns = [
    {
      title: 'URL',
      dataIndex: 'url',
      ellipsis: true,
      render: (url: string) => <Text ellipsis style={{ maxWidth: 420 }}>{url}</Text>,
    },
    { title: '状态码', dataIndex: 'statusCode', width: 80 },
    { title: '编码', dataIndex: 'charset', width: 90, render: (c: string) => <Tag>{c || 'utf-8'}</Tag> },
    { title: '大小', dataIndex: 'size', width: 90, render: fmtBytes },
    { title: '版本', dataIndex: 'version', width: 70 },
    { title: '抓取时间', dataIndex: 'fetchedAt', width: 180, render: (t: string) => fmtDateTime(t) },
    {
      title: '解析状态',
      dataIndex: 'parseTaskStatus',
      width: 110,
      render: (s: string, r: SnapshotItem) => {
        const st = s ?? r.parseStatus;
        return (
          <Space size={4}>
            <Tag color={STATUS_COLOR[st] || 'default'}>{st}</Tag>
            {st === 'failed' && r.parseTaskError && (
              <Text type="danger" style={{ fontSize: 12 }} ellipsis={{ tooltip: r.parseTaskError }}>
                {r.parseTaskError.slice(0, 20)}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: '分类',
      dataIndex: 'category',
      width: 180,
      render: (c: string) => (c ? <Tag color="blue">{c}</Tag> : <Text type="secondary">—</Text>),
    },
    {
      title: '操作',
      width: 180,
      render: (_: unknown, r: SnapshotItem) => (
        <Space size={4}>
          <Button size="small" icon={<EyeOutlined />} onClick={() => openSnapshot(r.id)}>
            原始 HTML
          </Button>
          <Button
            size="small"
            icon={<DiffOutlined />}
            disabled={snapshots.filter((s) => s.id !== r.id).length === 0}
            onClick={() => setDiffModal({ base: r })}
          >
            对比
          </Button>
        </Space>
      ),
    },
  ];

  if (!crawlerId) return <Empty />;

  const urlStats = stats?.urls || {};
  // 选中任务的解析状态计数（parse_state 聚合；缺省看快照列 = default 任务镜像）
  const taskCounts = selectedTask
    ? (stats?.snapshots?.parseTasks || {})[selectedTask] || {}
    : stats?.snapshots?.parseStatus || {};

  return (
    <div className="overflow-auto p-6">
      <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={4}>
              <Card size="small">
                <Text type="secondary">快照总数</Text>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{stats?.snapshots?.total ?? '—'}</div>
          </Card>
        </Col>
        <Col span={4}>
          <Card
            size="small"
            className="cursor-pointer transition-shadow hover:shadow-md"
            onClick={() => {
              setParseStatus('pending');
              setOffset(0);
              load(0, 'pending', selectedTask);
            }}
          >
            <Text type="secondary">待解析</Text>
            <div style={{ fontSize: 22, fontWeight: 600, color: '#fa8c16' }}>{taskCounts.pending ?? 0}</div>
          </Card>
        </Col>
        <Col span={4}>
          <Card size="small">
            <Text type="secondary">已抓取 URL</Text>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{urlStats.fetched ?? 0}</div>
          </Card>
        </Col>
        <Col span={4}>
          <Card size="small">
            <Text type="secondary">待抓取</Text>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{urlStats.queued ?? 0}</div>
          </Card>
        </Col>
        <Col span={4}>
          <Card size="small">
            <Text type="secondary">失败</Text>
            <div style={{ fontSize: 22, fontWeight: 600, color: '#ff4d4f' }}>{urlStats.failed ?? 0}</div>
          </Card>
        </Col>
        <Col span={4}>
          <Card size="small">
            <Text type="secondary">磁盘占用</Text>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{fmtBytes(stats?.diskBytes ?? 0)}</div>
          </Card>
        </Col>
      </Row>

      {/* 采集完成但所有解析任务规则为空 → 引导 */}
      {!hasRules && (stats?.snapshots?.total ?? 0) > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="已采集快照但未配置解析规则"
          description="快照目前只落库不抽取。在「配置」页添加解析任务（list 列表页回注链接 / fields 字段抽取），保存后即可对已有快照按任务执行解析。"
          action={
            <Button size="small" type="primary" onClick={() => navigate(`/apify/crawlers/${crawlerId}/config`)}>
              配置解析任务
            </Button>
          }
        />
      )}

      <Card
        size="small"
        title="快照索引"
        extra={
          <Space>
            <Select
              placeholder="解析任务"
              style={{ width: 180 }}
              value={selectedTask}
              onChange={(v) => {
                setSelectedTask(v);
                setParseStatus(undefined);
                setOffset(0);
                load(0, undefined, v);
              }}
              options={tasks.map((t) => ({ value: t.id, label: `${t.name} (${t.id})` }))}
            />
            <Select
              allowClear
              placeholder="解析状态"
              style={{ width: 130 }}
              value={parseStatus}
              onChange={(v) => {
                setParseStatus(v);
                setOffset(0);
                load(0, v, selectedTask);
              }}
              options={['pending', 'done', 'failed', 'skipped'].map((s) => ({ value: s, label: s }))}
            />
            <Button icon={<ControlOutlined />} onClick={() => navigate(`/apify/crawlers/${crawlerId}/config`)}>
              解析任务
            </Button>
            <Button icon={<ReloadOutlined />} onClick={handleReload}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={parseLoading}
              disabled={!selectedTask}
              onClick={() => triggerParse(false)}
            >
              触发解析
            </Button>
            <Button
              icon={<HistoryOutlined />}
              loading={parseLoading}
              disabled={!selectedTask}
              onClick={() => triggerParse(true)}
            >
              全量重放
            </Button>
          </Space>
        }
      >
        <Table<SnapshotItem>
          rowKey="id"
          size="small"
          loading={loading}
          columns={columns}
          dataSource={snapshots}
          pagination={{
            current: Math.floor(offset / 50) + 1,
            pageSize: 50,
            total,
            showSizeChanger: false,
            onChange: (page) => {
              setOffset((page - 1) * 50);
              load(page - 1, parseStatus, selectedTask);
            },
          }}
        />
      </Card>

      {/* 版本 Diff 对比 */}
      <Modal
        open={!!diffModal}
        title="快照版本对比"
        width={820}
        footer={null}
        onCancel={() => setDiffModal(null)}
      >
        {diffModal && (
          <>
            <Space style={{ marginBottom: 12 }}>
              <Text type="secondary">基线：{diffModal.base.url.slice(0, 60)} (v{diffModal.base.version})</Text>
              <Select
                placeholder="选择对比版本"
                style={{ width: 260 }}
                value={diffModal.target}
                onChange={(v) => setDiffModal({ ...diffModal, target: v, result: undefined })}
                options={snapshots
                  // 仅对比同一 URL 的历史版本（不同 URL 对比无意义）
                  .filter((s) => s.id !== diffModal.base.id && s.url === diffModal.base.url)
                  .map((s) => ({
                    value: s.id,
                    label: `v${s.version} · ${fmtDateTime(s.fetchedAt)} · ${fmtBytes(s.size)}`,
                  }))}
              />
              <Button type="primary" loading={diffLoading} disabled={!diffModal.target} onClick={runDiff}>
                对比
              </Button>
            </Space>
            {diffModal.result && (
              diffModal.result.changed ? (
                <div style={{ maxHeight: 420, overflow: 'auto', fontFamily: 'monospace', fontSize: 12, lineHeight: 1.6 }}>
                  {diffModal.result.removed.map((line, i) => (
                    <div key={`r${i}`} style={{ background: '#fff1f0', color: '#cf1322', padding: '0 8px', whiteSpace: 'pre-wrap' }}>
                      <Tag color="red" style={{ marginRight: 6 }}>-</Tag>{line || ' '}
                    </div>
                  ))}
                  {diffModal.result.added.map((line, i) => (
                    <div key={`a${i}`} style={{ background: '#f6ffed', color: '#389e0d', padding: '0 8px', whiteSpace: 'pre-wrap' }}>
                      <Tag color="green" style={{ marginRight: 6 }}>+</Tag>{line || ' '}
                    </div>
                  ))}
                </div>
              ) : (
                <Text type="secondary">两个版本内容一致（hash 相同或仅顺序差异）</Text>
              )
            )}
          </>
        )}
      </Modal>

    </div>
  );
}
