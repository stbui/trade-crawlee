'use client';

/**
 * Actor Builds 页面 — 对齐 console.apify.com/actors/:id/builds
 *
 * 表格列：Number | Status | Tag | Started | Finished | Duration | Image size | CU | Origin
 */

import { SearchOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import { useList } from '@refinedev/core';
import {
  Input, App, Button, Table, Tag, Empty, Space, Typography, Card, Badge, Flex,
} from 'antd';
import type { TableProps } from 'antd';
import { useState, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';

const PAGE_SIZE = 20;

const STATUS_CONF: Record<string, { color: string; label: string }> = {
  succeeded: { color: 'green', label: '成功' },
  failed: { color: 'red', label: '失败' },
  building: { color: 'blue', label: '构建中' },
  aborted: { color: 'orange', label: '已中止' },
};

/** ISO 时间 → 上海时间 YYYY-MM-DD HH:mm */
function fmtTime(t: string | undefined | null): string {
  if (!t) return '—';
  const d = new Date(t);
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace('T', ' ').slice(0, 16);
}

/** ms → 人类可读耗时 */
function fmtDuration(ms: number | undefined | null): string {
  if (ms == null) return '—';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m${s > 0 ? `${s  }s` : ''}`;
}

interface BuildItem {
  id?: string
  version: number
  buildTag?: string
  status?: string
  type?: string
  startedAt?: string
  createdAt?: string
  finishedAt?: string
  durationMs?: number
  imageSize?: number
  computeUnits?: number
  origin?: string
}

export default function ActorBuildsPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: __q, result: __r } = useList({ resource: `actors/${actorId}/builds`, pagination: { mode: 'off' } });
  const { isLoading, refetch } = __q ?? {};
  const builds = (__r?.data ?? []) as BuildItem[];
  const loading = isLoading;
  const refresh = refetch;
  const [building, setBuilding] = useState(false);
  const [search, setSearch] = useState('');

  const handleDelete = useCallback(async (version: number) => {
    if (!actorId) return;
    modal.confirm({
      title: '删除构建版本',
      content: `确定删除 v${version} 构建吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          const r = await fetch(`/v2/acts/${actorId}/versions/${version}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
          });
          const j = await r.json();
          if (j && j.data !== undefined) {
            message.success('删除成功');
            refresh();
          } else {
            message.error(j.msg || '删除失败');
          }
        } catch {
          message.error('删除请求失败');
        }
      },
    });
  }, [actorId, message, modal, refresh]);

  /** 过滤 + 默认排序后的完整列表 */
  const list = useMemo(() => {
    const items = (builds || []).filter((b: BuildItem) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return `v${b.version}`.includes(q) || (b.buildTag || '').toLowerCase().includes(q) || (b.status || '').toLowerCase().includes(q);
    });
    items.sort((a, b) => b.version - a.version);
    return items;
  }, [builds, search]);

  const latest = list[0] as BuildItem | undefined;

  const handleBuild = async () => {
    setBuilding(true);
    try {
      const r = await fetch(`/v2/acts/${actorId}/builds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buildDocker: false }),
      });
      const j = await r.json();
      if (j && j.data !== undefined) refresh();
    } catch { /* ignore */ }
    setBuilding(false);
  };

  const getStatusInfo = (b: BuildItem) => {
    const isSuccess = b.type === 'build_success' || b.status === 'succeeded';
    const isFail = b.type === 'build_failed' || b.status === 'failed';
    return isSuccess ? STATUS_CONF.succeeded : isFail ? STATUS_CONF.failed : STATUS_CONF.building;
  };

  const columns: TableProps<BuildItem>['columns'] = [
    {
      title: '数字',
      dataIndex: 'version',
      key: 'version',
      width: 90,
      sorter: (a, b) => a.version - b.version,
      defaultSortOrder: 'descend',
      render: (v: number) => <Typography.Text code>v{v}</Typography.Text>,
    },
    {
      title: '状态',
      key: 'status',
      width: 90,
      render: (_, record) => {
        const sc = getStatusInfo(record);
        return <Tag color={sc.color}>{sc.label}</Tag>;
      },
    },
    {
      title: 'Tag',
      key: 'buildTag',
      width: 130,
      render: (_, record) => <Typography.Text type="secondary">{record.buildTag || '-'}</Typography.Text>,
      ellipsis: true,
    },
    {
      title: '开始时间',
      key: 'startedAt',
      width: 150,
      sorter: (a, b) =>
        new Date(a.startedAt || a.createdAt || 0).getTime() - new Date(b.startedAt || b.createdAt || 0).getTime(),
      render: (_, record) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {fmtTime(record.startedAt || record.createdAt)}
        </Typography.Text>
      ),
    },
    {
      title: '结束时间',
      key: 'finishedAt',
      width: 150,
      render: (_, record) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {fmtTime(record.finishedAt)}
        </Typography.Text>
      ),
    },
    {
      title: '耗时',
      key: 'duration',
      width: 80,
      align: 'right',
      render: (_, record) => <Typography.Text type="secondary">{fmtDuration(record.durationMs)}</Typography.Text>,
    },
    {
      title: '图片大小',
      key: 'imageSize',
      width: 110,
      align: 'right',
      render: (_, record) => (
        <Typography.Text type="secondary">
          {record.imageSize ? `${(record.imageSize / 1024 / 1024).toFixed(1)} MB` : '-'}
        </Typography.Text>
      ),
    },
    {
      title: 'CU',
      key: 'computeUnits',
      width: 110,
      align: 'right',
      render: (_, record) => (
        <Typography.Text type="secondary">
          {record.computeUnits != null ? record.computeUnits.toFixed(4) : '-'}
        </Typography.Text>
      ),
    },
    {
      title: '来源',
      key: 'origin',
      width: 100,
      render: (_, record) => <Typography.Text type="secondary">{record.origin || '-'}</Typography.Text>,
    },
    {
      title: '',
      key: 'action',
      width: 48,
      fixed: 'right',
      render: (_, record) => (
        <Button
          type="text"
          danger
          icon={<DeleteOutlined />}
          onClick={e => { e.stopPropagation(); handleDelete(record.version); }}
        />
      ),
    },
  ];

  return (
    <Flex vertical gap="middle" style={{ padding: 16 }}>
      {/* 顶部工具栏 */}
      <Flex wrap="wrap" gap="middle" align="center" justify="space-between">
        <Space wrap size="middle">
          {latest && (
            <Badge status="processing" text={
              <Typography.Text strong>
                {latest.buildTag || `v${latest.version}`} (latest)
              </Typography.Text>
            } />
          )}
          <Typography.Text type="secondary">{list.length} 个版本</Typography.Text>
          <Input
            placeholder="搜索版本号 / Tag / 状态..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: 240 }}
            allowClear
          />
        </Space>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => refresh()} loading={loading}>
            刷新
          </Button>
          <Button type="primary" onClick={handleBuild} loading={building}>
            {building ? '构建中...' : '触发构建'}
          </Button>
        </Space>
      </Flex>

      {/* 构建列表 */}
      <Card styles={{ body: { padding: 0 } }}>
        <Table<BuildItem>
          rowKey={r => r.id || String(r.version)}
          dataSource={list}
          columns={columns}
          loading={loading && !list.length}
          locale={{ emptyText: <Empty description="暂无构建记录" /> }}
          scroll={{ x: 'max-content' }}
          onRow={record => ({
            onClick: () => navigate(`/apify/actors/${actorId}/builds/${record.version}`),
            style: { cursor: 'pointer' },
          })}
          size="small"
          pagination={{
            pageSize: PAGE_SIZE,
            showSizeChanger: false,
            showTotal: total => `共 ${total} 个版本`,
          }}
        />
      </Card>
    </Flex>
  );
}
