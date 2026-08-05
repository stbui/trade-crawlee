'use client';

/**
 * 快照浏览页（整站采集 — 模块 A 产物）
 *
 * 只读视图：URL Frontier 状态 + 快照索引列表 + 原始 HTML 回放。
 * 数据来自 /v2/crawlers/:crawlerId/{snapshots,stats} 与 /v2/crawlers/:crawlerId/runs（解析触发）。
 */

import { App, Button, Card, Col, Empty, Modal, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { EyeOutlined, ReloadOutlined, ThunderboltOutlined, HistoryOutlined, DiffOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { authHeaders, getToken } from '@/lib/api-client';

const { Text } = Typography;

interface SnapshotItem {
  id: string;
  url: string;
  statusCode: number;
  charset: string;
  size: number;
  version: number;
  fetchedAt: string;
  parseStatus: string;
}

const fmtBytes = (n: number) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;

const STATUS_COLOR: Record<string, string> = {
  pending: 'orange',
  done: 'green',
  failed: 'red',
  skipped: 'default',
};

export default function CrawlerSnapshotsPage() {
  const { message } = App.useApp();
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const [loading, setLoading] = useState(false);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [parseStatus, setParseStatus] = useState<string | undefined>();
  const [stats, setStats] = useState<Record<string, any> | null>(null);

  const load = useCallback(async (page: number, status?: string) => {
    if (!crawlerId) return;
    setLoading(true);
    try {
      const [snapRes, statsRes] = await Promise.all([
        fetch(`/v2/crawlers/${crawlerId}/snapshots?offset=${page * 50}&limit=50${status ? `&parseStatus=${status}` : ''}`, { headers: authHeaders() }),
        fetch(`/v2/crawlers/${crawlerId}/stats`, { headers: authHeaders() }),
      ]);
      const snap = await snapRes.json();
      const st = await statsRes.json();
      if (snap?.data) {
        setSnapshots(snap.data.items || []);
        setTotal(snap.data.total || 0);
      } else {
        message.error(snap?.error?.message || '加载快照失败');
      }
      if (st?.data) setStats(st.data);
    } catch {
      message.error('请求失败');
    } finally {
      setLoading(false);
    }
  }, [crawlerId, message]);

  useEffect(() => {
    load(0);
  }, [load]);

  const handleReload = () => load(Math.floor(offset / 50), parseStatus);

  // 触发离线解析：增量（pending）/ 全量重放（历史快照）
  const triggerParse = async (full: boolean) => {
    if (!crawlerId) return;
    try {
      const r = await fetch(`/v2/crawlers/${crawlerId}/runs`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ input: { mode: 'parse', full } }),
      });
      const j = await r.json();
      if (j?.data?.id) {
        message.success(full ? '已触发全量重放解析' : '已触发增量解析');
        setTimeout(handleReload, 2000);
      } else {
        message.error(j?.error?.message || '触发解析失败');
      }
    } catch {
      message.error('请求失败');
    }
  };

  const openSnapshot = (id: string) => {
    // 新窗口直链无法带 header，用 ?token= query（JwtAuthGuard 支持）
    const token = getToken();
    window.open(`/v2/snapshots/${id}/content${token ? `?token=${encodeURIComponent(token)}` : ''}`, '_blank');
  };

  // 版本 Diff 对比
  const [diffModal, setDiffModal] = useState<{ base: SnapshotItem; target?: string; result?: { removed: string[]; added: string[]; changed: boolean } } | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);

  const runDiff = async () => {
    if (!diffModal?.target) return;
    setDiffLoading(true);
    try {
      const r = await fetch(`/v2/snapshots/diff?a=${diffModal.base.id}&b=${diffModal.target}`, { headers: authHeaders() });
      const j = await r.json();
      if (j?.data) {
        setDiffModal({ ...diffModal, result: { removed: j.data.removed, added: j.data.added, changed: j.data.changed } });
      } else {
        message.error(j?.error?.message || '对比失败');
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
    { title: '抓取时间', dataIndex: 'fetchedAt', width: 180, render: (t: string) => new Date(t).toLocaleString() },
    {
      title: '解析状态',
      dataIndex: 'parseStatus',
      width: 100,
      render: (s: string) => <Tag color={STATUS_COLOR[s] || 'default'}>{s}</Tag>,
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
  const parseStats = stats?.snapshots?.parseStatus || {};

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
          <Card size="small">
            <Text type="secondary">待解析</Text>
            <div style={{ fontSize: 22, fontWeight: 600, color: '#fa8c16' }}>{parseStats.pending ?? 0}</div>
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

      <Card
        size="small"
        title="快照索引"
        extra={
          <Space>
            <Select
              allowClear
              placeholder="解析状态"
              style={{ width: 130 }}
              value={parseStatus}
              onChange={(v) => {
                setParseStatus(v);
                setOffset(0);
                load(0, v);
              }}
              options={['pending', 'done', 'failed', 'skipped'].map((s) => ({ value: s, label: s }))}
            />
            <Button icon={<ReloadOutlined />} onClick={handleReload}>
              刷新
            </Button>
            <Button type="primary" icon={<ThunderboltOutlined />} onClick={() => triggerParse(false)}>
              触发解析
            </Button>
            <Button icon={<HistoryOutlined />} onClick={() => triggerParse(true)}>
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
              load(page - 1, parseStatus);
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
                  .filter((s) => s.id !== diffModal.base.id)
                  .map((s) => ({
                    value: s.id,
                    label: `v${s.version} · ${new Date(s.fetchedAt).toLocaleString()} · ${(s.size / 1024).toFixed(1)}KB`,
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
