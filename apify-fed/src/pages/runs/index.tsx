/**
 * RunsPage — 全局运行记录列表页（已迁移至 Refine 数据层）
 */

import {
  SearchOutlined, ArrowLeftOutlined, EyeOutlined, ReloadOutlined, StopOutlined, DeleteOutlined,
} from '@ant-design/icons';
import { useList, useDelete, useCustomMutation } from '@refinedev/core';
import {
  App, Input, Table, Tag, Typography, Card, Button, Flex, Space, Avatar, Empty, Result, Tooltip,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useMemo, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, StatusBadgeIcon } from '@/components';
import type { BulkAction } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Run } from '@/types';

const { Text, Title, Paragraph } = Typography;

// ─── 工具函数（不变）───

function fmtDateTime(iso?: string) {
  if (!iso) return { date: '—', time: '' };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('sv-SE'),
    time: d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function fmtDuration(ms?: number) {
  if (!ms) return '—';
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s}s`;
}

function actorAvatar(icon?: string, name?: string) {
  if (icon) return icon;
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name || '?')}&size=60&background=e6e8ea&color=999`;
}

function fmtUsage(val: number) {
  return val != null ? `$${val.toFixed(2)}` : <Text type="secondary">—</Text>;
}

function fmtNumber(val: number) {
  return val != null ? val.toLocaleString() : <Text type="secondary">—</Text>;
}

// ─── Hook：筛选/选择 状态管理（不变）───

function useRunFilters(runs: Run[]) {
  const [search, setSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const filtered = useMemo(() => {
    let r = runs;
    if (search) {
      const q = search.toLowerCase();
      r = r.filter(x =>
        (x.id || '').toLowerCase().includes(q) ||
        (x.actorName || '').toLowerCase().includes(q) ||
        (x.actorId || '').toLowerCase().includes(q),
      );
    }
    return r;
  }, [runs, search]);

  const clearSelection = useCallback(() => setSelectedKeys([]), []);

  const handleSearch = useCallback((v: string) => {
    setSearch(v);
    clearSelection();
  }, [clearSelection]);

  return { search, handleSearch, selectedKeys, setSelectedKeys, filtered, clearSelection };
}

// ─── 单元格渲染函数（不变）───

function renderStatusCell(record: Run) {
  const badge = <StatusBadgeIcon status={record.status} />;
  return record.statusMessage
    ? <Tooltip title={record.statusMessage}>{badge}</Tooltip>
    : badge;
}

function renderActorCell(record: Run, onNavigate: (path: string) => void) {
  return (
    <Flex align="center" gap={6}>
      <Avatar
        size={24} shape="square"
        src={actorAvatar(record.actorIcon, record.actorName)}
        style={{ borderRadius: 4, flexShrink: 0, background: '#e6e8ea' }}
      >
        {(record.actorName || '?').charAt(0).toUpperCase()}
      </Avatar>
      <Typography.Link
        onClick={(e) => { e.stopPropagation(); onNavigate(`/apify/actors/${record.actorId}`); }}
        style={{ fontSize: 13 }}
      >
        {record.actorName || record.actorId}
      </Typography.Link>
    </Flex>
  );
}

function renderTimeCell(iso?: string) {
  if (!iso) return <Text type="secondary">—</Text>;
  const d = fmtDateTime(iso);
  return (
    <div>
      <div style={{ fontSize: 13, lineHeight: '1.4' }}>{d.date}</div>
      <Text type="secondary" style={{ fontSize: 12, lineHeight: '1.3' }}>{d.time}</Text>
    </div>
  );
}

function renderActionsCell(
  record: Run,
  onView: (id: string) => void,
  onDelete: (id: string) => void,
  onAbort: (id: string) => void,
  onRetry: (record: Run) => void,
) {
  const isRunning = record.status === 'running' || record.status === 'pending';
  const isFailed = record.status === 'failed' || record.status === 'aborted' || record.status === 'timeout';

  return (
    <Flex gap={2} onClick={e => e.stopPropagation()}>
      <Tooltip title="查看详情">
        <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => onView(record.id)} />
      </Tooltip>
      {isRunning && (
        <Tooltip title="中止">
          <Button type="text" size="small" icon={<StopOutlined />} onClick={() => onAbort(record.id)} danger />
        </Tooltip>
      )}
      {isFailed && (
        <Tooltip title="重新运行">
          <Button type="text" size="small" icon={<ReloadOutlined />} onClick={() => onRetry(record)} />
        </Tooltip>
      )}
      <Tooltip title="删除">
        <Button type="text" size="small" icon={<DeleteOutlined />} onClick={() => onDelete(record.id)} danger />
      </Tooltip>
    </Flex>
  );
}

// ─── 列配置工厂（不变）───

function createRunColumns(
  navigate: ReturnType<typeof useNavigate>,
  handleDeleteOne: (id: string) => void,
  handleAbortOne: (id: string) => void,
  handleRetryOne: (record: Run) => void,
): ColumnsType<Run> {
  const onView = (id: string) => navigate(`/apify/actors/runs/${id}`);

  return [
    {
      title: '状态', dataIndex: 'status', key: 'status', width: 90,
      render: (_, record) => renderStatusCell(record),
    },
    {
      title: '执行器', key: 'actor', minWidth: 160,
      render: (_, record) => renderActorCell(record, navigate),
    },
    {
      title: '结果', dataIndex: 'itemsCount', key: 'itemsCount', width: 70, className: 'r',
      render: (val: number) => fmtNumber(val),
    },
    {
      title: '用量', dataIndex: 'usageUsd', key: 'usageUsd', width: 70, className: 'r',
      render: (val: number) => fmtUsage(val),
    },
    {
      title: '运行时间', key: 'startedAt', width: 140,
      sorter: (a, b) =>
        new Date(a.startedAt || a.createdAt || 0).getTime() -
        new Date(b.startedAt || b.createdAt || 0).getTime(),
      render: (_, record) => {
        const start = renderTimeCell(record.startedAt);
        if (!record.finishedAt) return start;
        const end = record.finishedAt ? fmtDateTime(record.finishedAt) : null;
        return (
          <Tooltip
            title={
              <div style={{ fontSize: 12, lineHeight: '1.6' }}>
                <div>开始：{fmtDateTime(record.startedAt).date} {fmtDateTime(record.startedAt).time}</div>
                {end && <div>结束：{end.date} {end.time}</div>}
              </div>
            }
          >
            {start}
          </Tooltip>
        );
      },
    },
    {
      title: '耗时', dataIndex: 'durationMs', key: 'durationMs', width: 70, className: 'r',
      render: (val: number) => (val ? fmtDuration(val) : <Text type="secondary">—</Text>),
    },
    {
      title: '版本/来源', key: 'meta', width: 120,
      render: (_, record) => {
        const tags: ReactNode[] = [];
        if (record.buildTag) {
          tags.push(<Tag key="build" style={{ fontSize: 11, lineHeight: '18px', margin: 0 }}>{record.buildTag}</Tag>);
        }
        if (record.origin) {
          tags.push(<Tag key="origin" color="default" style={{ fontSize: 11, lineHeight: '18px', margin: 0 }}>{record.origin}</Tag>);
        }
        return tags.length > 0 ? <Flex gap={4} wrap="wrap">{tags}</Flex> : <Text type="secondary">—</Text>;
      },
    },
    {
      title: '操作', key: 'actions', width: 100,
      render: (_, record) => renderActionsCell(record, onView, handleDeleteOne, handleAbortOne, handleRetryOne),
    },
  ];
}

// ─── 错误态视图（不变）───

function FetchErrorView({ error, onRetry, onBack }: { error: string; onRetry: () => void; onBack: () => void }) {
  return (
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      <Button icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: '1.6rem' }} />
      <Result
        status="error"
        title="加载失败"
        subTitle={error}
        extra={<Button type="primary" onClick={onRetry}>重试</Button>}
      />
    </Card>
  );
}

// ─── 空态视图（不变）───

function EmptyView({ searching }: { searching: boolean }) {
  return (
    <Card>
      <Empty description={searching ? '没有匹配的运行记录' : '暂无运行记录'} />
    </Card>
  );
}

// ─── 主页面 ───

export default function RunsPage() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  // ── Refine useList：获取运行列表 ──
  const { query: __q, result: __r } = useList<Run>({
    resource: 'runs',
    pagination: { mode: 'off' },
  });
  const runs = (__r?.data ?? []) as Run[];
  const { isLoading, refetch, isError } = __q ?? {};
  const loading = isLoading;

  // ── Refine mutations ──
  const { mutateAsync: deleteRun } = useDelete();
  const { mutateAsync: customMutate } = useCustomMutation();

  const { search, handleSearch, selectedKeys, setSelectedKeys, filtered, clearSelection } = useRunFilters(runs);

  /** 批量中止 */
  const handleBulkAbort = useCallback(async () => {
    let success = 0;
    for (const id of selectedKeys) {
      try {
        await customMutate({ url: `/runs/${id}/abort`, method: 'post', values: {} });
        success++;
      } catch { /* 忽略单条失败 */ }
    }
    message.success(`已提交 ${success} 条中止请求`);
    clearSelection();
    refetch();
  }, [selectedKeys, customMutate, clearSelection, message, refetch]);

  /** 批量删除 */
  const handleBulkDelete = useCallback(async () => {
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${selectedKeys.length} 条运行记录吗？此操作不可撤销。`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedKeys) {
          try {
            await deleteRun({ resource: 'runs', id, successNotification: false });
            success++;
          } catch { /* 忽略单条失败 */ }
        }
        message.success(`已删除 ${success} 条运行记录`);
        clearSelection();
        refetch();
      },
    });
  }, [selectedKeys, deleteRun, clearSelection, modal, message, refetch]);

  /** 删除单条 */
  const handleDeleteOne = useCallback((id: string) => {
    modal.confirm({
      title: '删除运行记录',
      content: '确定删除该条运行记录吗？此操作不可撤销。',
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        await deleteRun({ resource: 'runs', id, successNotification: false });
        message.success('已删除');
        refetch();
      },
    });
  }, [deleteRun, modal, message, refetch]);

  /** 中止单条 */
  const handleAbortOne = useCallback(async (id: string) => {
    try {
      await customMutate({ url: `/runs/${id}/abort`, method: 'post', values: {} });
      message.success('已发送中止请求');
      refetch();
    } catch {
      message.error('中止请求失败');
    }
  }, [customMutate, message, refetch]);

  /** 重试单条 */
  const handleRetryOne = useCallback(async (record: Run) => {
    try {
      const result = await customMutate({
        url: `/actors/${record.actorId}/runs`,
        method: 'post',
        values: { input: record.input ?? {} },
      });
      if (result.data) {
        message.success('已重新触发运行');
      } else {
        message.error('重试失败');
      }
    } catch {
      message.error('请求失败');
    }
    refetch();
  }, [customMutate, message, refetch]);

  const bulkActions: BulkAction[] = useMemo(() => [
    { label: '中止', onClick: handleBulkAbort, danger: true },
    { label: '删除', onClick: handleBulkDelete, danger: true },
  ], [handleBulkAbort, handleBulkDelete]);

  const columns = useMemo(() =>
    createRunColumns(navigate, handleDeleteOne, handleAbortOne, handleRetryOne),
  [navigate, handleDeleteOne, handleAbortOne, handleRetryOne],
  );

  // ── 状态分发 ──
  if (loading) return <PageLoader />;
  if (isError) return <FetchErrorView error="数据加载异常，请稍后重试" onRetry={() => refetch()} onBack={() => navigate('/apify/actors')} />;

  return (
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      <Flex justify="space-between" align="center" style={{ marginBottom: '0.8rem' }}>
        <Title level={4} style={{ fontWeight: 650, margin: 0 }}>运行记录</Title>
        <Space><Button>API</Button></Space>
      </Flex>
      <Paragraph type="secondary" style={{ marginBottom: '1.6rem' }}>
        运行记录展示执行器的执行历史。{' '}
        <a href="https://docs.apify.com/platform/actors/running" target="_blank" style={{ color: '#246dff', textDecoration: 'none' }} rel="noreferrer">了解更多</a>
      </Paragraph>

      <Flex justify="space-between" align="center" wrap style={{ marginBottom: 12, gap: 8 }}>
        <Space wrap>
          <Input.Search
            prefix={<SearchOutlined />}
            placeholder="搜索 ID / 执行器名称..." allowClear
            value={search} onChange={e => handleSearch(e.target.value)}
            style={{ width: 260 }}
          />
          <BulkActionBar selectedCount={selectedKeys.length} onClear={clearSelection} actions={bulkActions} />
        </Space>
        <Text type="secondary" style={{ fontWeight: 500 }}>{filtered.length} 条运行记录</Text>
      </Flex>

      {filtered.length === 0 ? (
        <EmptyView searching={!!search} />
      ) : (
        <Table<Run>
          dataSource={filtered} columns={columns} rowKey="id"
          rowSelection={{ selectedRowKeys: selectedKeys, onChange: (keys) => setSelectedKeys(keys as string[]) }}
          size="small" scroll={{ x: 'max-content' }}
          pagination={{
            defaultPageSize: 50, pageSizeOptions: [20, 50, 100, 200],
            showSizeChanger: true, showQuickJumper: true,
            showTotal: total => `共 ${total} 条`,
          }}
          onRow={record => ({
            style: { cursor: 'pointer' },
            onClick: () => navigate(`/apify/actors/runs/${record.id}`),
          })}
          locale={{ emptyText: <Empty description="暂无运行记录" /> }}
        />
      )}
    </Card>
  );
}
