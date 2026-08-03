/**
 * RunsTable — 运行记录表格（自包含：数据请求 + 筛选 + 工具栏 + 操作）
 *
 * 职责内聚：Refine useList 数据层、搜索/选择状态、批量操作、单条操作
 * （删除/中止/重跑）、工具栏渲染与表格展示全部在本组件内完成。
 */

import {
  SearchOutlined, ArrowLeftOutlined, EyeOutlined, ReloadOutlined, StopOutlined, DeleteOutlined,
} from '@ant-design/icons';
import { useList, useDelete, useCustomMutation } from '@refinedev/core';
import { App, Input, Select, Card, Table, Tag, Typography, Button, Flex, Space, Avatar, Empty, Result, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useState, useMemo, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, StatusBadgeIcon, TableSkeleton } from '@/components';
import type { BulkAction } from '@/components';
import type { Run } from '@/types';

const { Text } = Typography;

// ─── 工具函数 ───

function fmtDateTime(iso?: string) {
  if (!iso) return '—';
  return dayjs(iso).format('YYYY-MM-DD HH:mm:ss');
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

/** 状态筛选选项 */
const STATUS_FILTERS = [
  { value: '', label: '全部状态' },
  { value: 'running', label: '运行中' },
  { value: 'succeeded', label: '成功' },
  { value: 'failed', label: '失败' },
  { value: 'aborted', label: '已中止' },
  { value: 'timeout', label: '超时' },
];

// ─── Hook：筛选/选择 状态管理 ───

function useRunFilters(runs: Run[]) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const filtered = useMemo(() => {
    let r = runs;
    if (statusFilter) r = r.filter(x => x.status === statusFilter);
    if (search) {
      const q = search.toLowerCase();
      r = r.filter(x =>
        (x.id || '').toLowerCase().includes(q) ||
        (x.actorName || '').toLowerCase().includes(q) ||
        (x.actorId || '').toLowerCase().includes(q),
      );
    }
    return r;
  }, [runs, search, statusFilter]);

  const clearSelection = useCallback(() => setSelectedKeys([]), []);

  const handleSearch = useCallback((v: string) => {
    setSearch(v);
    clearSelection();
  }, [clearSelection]);

  return { search, handleSearch, statusFilter, setStatusFilter, selectedKeys, setSelectedKeys, filtered, clearSelection };
}

// ─── 单元格渲染 ───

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
        className="rounded flex-shrink-0 bg-line"
      >
        {(record.actorName || '?').charAt(0).toUpperCase()}
      </Avatar>
      <Typography.Link
        onClick={(e) => { e.stopPropagation(); onNavigate(`/apify/actors/${record.actorId}`); }}
        className="text-sm"
      >
        {record.actorName || record.actorId}
      </Typography.Link>
    </Flex>
  );
}

function renderTimeCell(iso?: string) {
  if (!iso) return <Text type="secondary">—</Text>;
  return <span className="text-sm whitespace-nowrap">{fmtDateTime(iso)}</span>;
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
    <Flex gap={2} wrap onClick={e => e.stopPropagation()}>
      <Tooltip title="查看详情">
        <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => onView(record.id)}>查看</Button>
      </Tooltip>
      {isRunning && (
        <Tooltip title="中止">
          <Button type="text" size="small" icon={<StopOutlined />} onClick={() => onAbort(record.id)} danger>中止</Button>
        </Tooltip>
      )}
      {isFailed && (
        <Tooltip title="重新运行">
          <Button type="text" size="small" icon={<ReloadOutlined />} onClick={() => onRetry(record)}>重跑</Button>
        </Tooltip>
      )}
      <Tooltip title="删除">
        <Button type="text" size="small" icon={<DeleteOutlined />} onClick={() => onDelete(record.id)} danger>删除</Button>
      </Tooltip>
    </Flex>
  );
}

// ─── 列配置工厂 ───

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
      title: '执行器', key: 'actor', minWidth: 220,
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
      title: '开始时间', key: 'startedAt', width: 140,
      sorter: (a, b) =>
        new Date(a.startedAt || a.createdAt || 0).getTime() -
        new Date(b.startedAt || b.createdAt || 0).getTime(),
      render: (_, record) => renderTimeCell(record.startedAt),
    },
    {
      title: '结束时间', key: 'finishedAt', width: 140,
      render: (_, record) => renderTimeCell(record.finishedAt),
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
          tags.push(<Tag key="build" className="text-xs leading-4 m-0">{record.buildTag}</Tag>);
        }
        if (record.origin) {
          tags.push(<Tag key="origin" color="default" className="text-xs leading-4 m-0">{record.origin}</Tag>);
        }
        return tags.length > 0 ? <Flex gap={4} wrap="wrap">{tags}</Flex> : <Text type="secondary">—</Text>;
      },
    },
    {
      title: '操作', key: 'actions', width: 200,
      render: (_, record) => renderActionsCell(record, onView, handleDeleteOne, handleAbortOne, handleRetryOne),
    },
  ];
}

// ─── 表格组件（自包含数据请求 + 工具栏 + 操作） ───

interface RunsTableProps {
  /** 传入 actorId 时仅显示该执行器的运行记录（actor 详情子页） */
  actorId?: string
  /** 传入 taskId 时仅显示该任务触发的运行记录（任务详情子页） */
  taskId?: string
}

export function RunsTable({ actorId, taskId }: RunsTableProps = {}) {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  // ── Refine useList：获取运行列表（全局 / 按 actor / 按任务过滤） ──
  const { query: __q, result: __r } = useList<Run>({
    resource: taskId ? `tasks/${taskId}/runs` : actorId ? `actors/${actorId}/runs` : 'runs',
    pagination: { mode: 'off' },
  });
  const runs = (__r?.data ?? []) as Run[];
  const { isLoading, refetch, isError } = __q ?? {};
  const loading = isLoading;

  // ── Refine mutations ──
  const { mutateAsync: deleteRun } = useDelete();
  const { mutateAsync: customMutate } = useCustomMutation();

  const { search, handleSearch, statusFilter, setStatusFilter, selectedKeys, setSelectedKeys, filtered, clearSelection } = useRunFilters(runs);

  /** 批量中止 */
  const handleBulkAbort = useCallback(async () => {
    let success = 0;
    for (const id of selectedKeys) {
      try {
        await customMutate({ url: `/actor-runs/${id}/abort`, method: 'post', values: {} });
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
      await customMutate({ url: `/actor-runs/${id}/abort`, method: 'post', values: {} });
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
        url: `/acts/${record.actorId}/runs`,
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

  // if (loading) return <TableSkeleton />;
  if (isError) {
    return (
      <Result
        status="error"
        title="加载失败"
        subTitle="数据加载异常，请稍后重试"
        extra={
          <Flex gap={8}>
            <Button onClick={() => navigate('/apify/actors')}>返回执行器</Button>
            <Button type="primary" onClick={() => refetch()}>重试</Button>
          </Flex>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* 工具栏 */}
      <Flex justify="space-between" align="center" wrap className="gap-2">
        <Space wrap>
          <Input.Search
            prefix={<SearchOutlined />}
            placeholder={actorId ? '搜索 ID / 运行号...' : '搜索 ID / 执行器名称...'}
            allowClear
            value={search} onChange={e => handleSearch(e.target.value)}
            className="w-[220px]"
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_FILTERS}
            className="w-[110px]"
            size="middle"
          />
          <BulkActionBar selectedCount={selectedKeys.length} onClear={clearSelection} actions={bulkActions} />
        </Space>
        <Text type="secondary" className="font-medium">{filtered.length} 条运行记录</Text>
      </Flex>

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
          className: 'cursor-pointer',
          onClick: () => navigate(`/apify/actors/runs/${record.id}`),
        })}
        locale={{ emptyText: <Empty description="暂无运行记录" /> }}
      />
    </div>
  );
}
