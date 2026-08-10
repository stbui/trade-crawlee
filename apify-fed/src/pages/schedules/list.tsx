'use client';

/**
 * SchedulesTable — 定时任务表格（自包含：数据请求 + 筛选 + 批量操作 + 行内操作）
 *
 * 职责内聚：Refine useList 数据层、搜索/选择状态、批量启用/暂停/删除、
 * 行内运行/编辑/复制/导出/删除、工具栏渲染与表格展示全部在本组件内完成。
 */

import {
  PlusOutlined, SearchOutlined, PlayCircleOutlined,
  EditOutlined, CopyOutlined, ExportOutlined, DeleteOutlined,
  ClockCircleOutlined, MoreOutlined,
} from '@ant-design/icons';
import { useList, useCreate, useUpdate, useDelete } from '@refinedev/core';
import {
  App, Table, Button, Input, Tag, Switch, Space, Typography,
  Dropdown, Tooltip, Flex,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { TableSkeleton } from '@/components';
import { fmtTime, explainCron, actionSummary } from './utils';
import type { Schedule, ScheduleAction } from '@/types';
import { apiFetch } from '@/lib/api-client';
import { api } from "@/utils/resource";

const { Text } = Typography;

// ─── 表格组件 ───

interface SchedulesTableProps {
  /** 传入 actorId 时仅显示动作包含该执行器的定时任务（actor 详情子页） */
  actorId?: string
}

export function SchedulesTable({ actorId }: SchedulesTableProps = {}) {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  // ── Refine useList：获取定时任务列表 ──
  const { query: __q, result: __r } = useList<Schedule>({
    resource: 'schedules',
    pagination: { mode: 'off' },
  });
  const { isLoading, refetch } = __q ?? {};
  const schedules = (__r?.data ?? []) as Schedule[];
  const loading = isLoading;

  // ── Refine mutations ──
  const { mutateAsync: createSchedule } = useCreate();
  const { mutateAsync: updateSchedule } = useUpdate();
  const { mutateAsync: deleteSchedule } = useDelete();

  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /** 搜索过滤（名称/描述）+ actorId 过滤（动作含该执行器） */
  const filtered = useMemo(() => {
    let list = schedules;
    if (actorId) {
      list = list.filter(s => (s.actions ?? []).some(a => a.actorId === actorId));
    }
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(s =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q),
      );
    }
    return list;
  }, [schedules, search, actorId]);

  /** 行内切换启用/停用 */
  const handleToggle = useCallback(async (schedule: Schedule, checked: boolean) => {
    try {
      await updateSchedule({
        resource: 'schedules',
        id: schedule.id,
        values: { isEnabled: checked },
      });
      message.success(checked ? '已启用' : '已暂停');
      refetch();
    } catch {
      message.error('操作失败');
    }
  }, [updateSchedule, message, refetch]);

  /** 立即运行 */
  const handleRunNow = useCallback(async (schedule: Schedule) => {
    if (!schedule.actions || schedule.actions.length === 0) {
      message.warning('该定时任务没有配置执行动作');
      return;
    }
    let successCount = 0;
    for (const action of schedule.actions) {
      try {
        if (action.type === 'RUN_ACTOR' && action.actorId) {
          await apiFetch(api.actRuns(action.actorId), {
            method: 'POST',
            body: JSON.stringify({ input: action.input || {} }),
          });
          successCount++;
        } else if (action.type === 'RUN_CRAWLER' && action.crawlerId) {
          await apiFetch(api.crawlerRuns(action.crawlerId), {
            method: 'POST',
            body: JSON.stringify({ input: action.input || {} }),
          });
          successCount++;
        }
      } catch { /* 忽略单条失败 */ }
    }
    if (successCount > 0) { message.success(`已触发 ${successCount} 个运行`); refetch(); }
    else message.error('触发失败');
  }, [message, refetch]);

  /** 删除确认 */
  const handleDelete = useCallback((schedule: Schedule) => {
    modal.confirm({
      title: '删除定时任务',
      content: `确定删除「${schedule.name}」吗？删除后该调度将不再触发任何运行。`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        try {
          await deleteSchedule({ resource: 'schedules', id: schedule.id, successNotification: false });
          message.success('已删除');
          refetch();
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [deleteSchedule, modal, message, refetch]);

  /** 复制 Schedule */
  const handleDuplicate = useCallback(async (schedule: Schedule) => {
    try {
      await createSchedule({
        resource: 'schedules',
        values: {
          name: `${schedule.name} (副本)`,
          description: schedule.description,
          cronExpression: schedule.cronExpression,
          timezone: schedule.timezone,
          isEnabled: false,
          actions: schedule.actions,
        },
      });
      message.success('已创建副本');
      refetch();
    } catch {
      message.error('复制失败');
    }
  }, [createSchedule, message, refetch]);

  /** 导出 JSON */
  const handleExport = useCallback((schedule: Schedule) => {
    const blob = new Blob([JSON.stringify(schedule, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${schedule.name || schedule.id}.json`; a.click();
    URL.revokeObjectURL(url);
  }, []);

  /** 批量删除 */
  const handleBatchDelete = useCallback(() => {
    const count = selectedRowKeys.length;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${count} 个定时任务吗？`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await deleteSchedule({ resource: 'schedules', id: id as string, successNotification: false });
            success++;
          } catch { /* 忽略 */ }
        }
        message.success(`已删除 ${success} 个定时任务`);
        setSelectedRowKeys([]);
        refetch();
      },
    });
  }, [selectedRowKeys, deleteSchedule, modal, message, refetch]);

  /** 批量启用/停用 */
  const handleBatchToggle = useCallback(async (enabled: boolean) => {
    let success = 0;
    for (const id of selectedRowKeys) {
      try {
        await updateSchedule({
          resource: 'schedules',
          id: id as string,
          values: { isEnabled: enabled },
        });
        success++;
      } catch { /* 忽略 */ }
    }
    message.success(`已${enabled ? '启用' : '暂停'} ${success} 个定时任务`);
    setSelectedRowKeys([]);
    refetch();
  }, [selectedRowKeys, updateSchedule, message, refetch]);

  /** 列定义 */
  const columns: ColumnsType<Schedule> = useMemo(() => [
    {
      title: '名称', dataIndex: 'name', key: 'name', width: 220,
      render: (name: string, record: Schedule) => (
        <Space>
          <a onClick={() => navigate(`/apify/schedules/${record.id}`)} className="font-medium">
            {name || `Schedule ${record.id?.slice(0, 8)}`}
          </a>
          {record.isExclusive && (
            <Tooltip title="排他模式：前次运行未完成则跳过">
              <Tag color="purple" className="text-xs leading-4">排他</Tag>
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: '描述', dataIndex: 'description', key: 'description', ellipsis: true,
      render: (v: string) => v ? <Text type="secondary" ellipsis>{v}</Text> : <Text type="secondary">—</Text>,
    },
    {
      title: '执行对象', key: 'actions', width: 140,
      render: (_, record) => <Text type="secondary">{actionSummary(record.actions)}</Text>,
    },
    {
      title: 'Cron 表达式', dataIndex: 'cronExpression', key: 'cronExpression', width: 150,
      render: (cron: string) => (
        <Tooltip title={explainCron(cron)}>
          <Tag icon={<ClockCircleOutlined />} className="text-xs font-mono">
            {cron || '手动'}
          </Tag>
        </Tooltip>
      ),
    },
    {
      title: '状态', key: 'status', width: 100,
      sorter: (a: Schedule, b: Schedule) => Number(a.isEnabled) - Number(b.isEnabled),
      render: (_, record) => (
        <Switch
          size="small" checked={record.isEnabled}
          onChange={checked => handleToggle(record, checked)}
          checkedChildren="启用" unCheckedChildren="停用"
        />
      ),
    },
    {
      title: '上次运行', dataIndex: 'lastRunAt', key: 'lastRunAt', width: 150,
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '下次运行', dataIndex: 'nextRunAt', key: 'nextRunAt', width: 150,
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '操作', key: 'action', width: 200, fixed: 'right' as const,
      render: (_, record) => (
        <Space size={2} onClick={e => e.stopPropagation()}>
          <Tooltip title="立即运行">
            <Button type="text" size="small" icon={<PlayCircleOutlined />} onClick={() => handleRunNow(record)}>运行</Button>
          </Tooltip>
          <Tooltip title="编辑">
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => navigate(`/apify/schedules/${record.id}/edit`)}>编辑</Button>
          </Tooltip>
          <Tooltip title="删除">
            <Button type="text" size="small" icon={<DeleteOutlined />} danger onClick={() => handleDelete(record)}>删除</Button>
          </Tooltip>
          <Dropdown
            menu={{
              items: [
                { key: 'duplicate', icon: <CopyOutlined />, label: '复制' },
                { key: 'export', icon: <ExportOutlined />, label: '导出 JSON' },
              ],
              onClick: ({ key }) => {
                if (key === 'duplicate') handleDuplicate(record);
                else if (key === 'export') handleExport(record);
              },
            }}
            trigger={['click']}
          >
            <Button type="text" size="small" icon={<MoreOutlined />} />
          </Dropdown>
        </Space>
      ),
    },
  ], [navigate, handleToggle, handleRunNow, handleDelete, handleDuplicate, handleExport]);

  if (loading && schedules.length === 0) return <TableSkeleton />;

  return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      {/* 工具栏 */}
      <Flex justify="space-between" align="center" wrap className="gap-2">
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder="搜索定时任务..." allowClear
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-[280px]"
          />
          {selectedRowKeys.length > 0 && (
            <Space>
              <Button size="small" onClick={() => handleBatchToggle(true)}>批量启用</Button>
              <Button size="small" onClick={() => handleBatchToggle(false)}>批量暂停</Button>
              <Button size="small" danger onClick={handleBatchDelete}>批量删除</Button>
              <Button size="small" onClick={() => setSelectedRowKeys([])}>取消选择</Button>
            </Space>
          )}
        </Space>
        <Space>
          <Text type="secondary" className="font-medium">{filtered.length} 个定时任务</Text>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/schedules/new')}>新建定时任务</Button>
        </Space>
      </Flex>

      {/* 表格 */}
      <Table<Schedule>
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        scroll={{ x: 1300 }}
        pagination={{
          showSizeChanger: true, showQuickJumper: true,
          showTotal: (total) => `共 ${total} 条`,
          defaultPageSize: 20, pageSizeOptions: [10, 20, 50, 100],
        }}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys) => setSelectedRowKeys(keys),
        }}
        onRow={(record) => ({
          className: 'cursor-pointer',
          onClick: () => navigate(`/apify/schedules/${record.id}`),
        })}
        locale={{ emptyText: '暂无定时任务' }}
        size="middle"
      />
    </div>
  );
}
