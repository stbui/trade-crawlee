'use client';

/**
 * Apify Schedules 列表页（已迁移至 Refine 数据层）
 *
 * 职责单一：
 * - 工具函数：cron 说明 / 时间格式化 / 动作摘要
 * - 单元格渲染函数：纯函数，无副作用
 * - 列配置工厂：createScheduleColumns
 * - useScheduleFilters：筛选/分页/选择 状态管理
 * - SchedulesPage：薄层编排
 */

import {
  PlusOutlined, SearchOutlined, PlayCircleOutlined,
  EditOutlined, CopyOutlined, ExportOutlined, DeleteOutlined,
  ClockCircleOutlined, MoreOutlined,
} from '@ant-design/icons';
import { useList, useCreate, useUpdate, useDelete } from '@refinedev/core';
import {
  App, Table, Button, Input, Tag, Switch, Space, Typography,
  Dropdown, Tooltip, Flex, Card,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router';

import PageLoader from '@/components/page-loader';
import type { Schedule, ScheduleAction } from '@/types';

const { Text } = Typography;

// ─── 工具函数（不变）───

/** Cron 表达式 → 中文说明 */
function explainCron(cron: string): string {
  if (!cron) return '未设置';
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return cron;
  const [m, h, dom, , dow] = parts;
  const desc: string[] = [];
  if (m.startsWith('*/')) desc.push(`每 ${m.slice(2)} 分钟`);
  else if (m === '*') desc.push('每分钟');
  else if (m !== '*') desc.push(`${m} 分`);
  if (h === '*') desc.push('每小时');
  else if (h.startsWith('*/')) desc.push(`每 ${h.slice(2)} 小时`);
  else if (h !== '*') desc.push(`${h} 时`);
  if (dom === '*' && dow === '*') desc.push('每天');
  else if (dow !== '*') desc.push(`周${dow}`);
  else if (dom !== '*') desc.push(`${dom} 号`);
  return desc.join('，') || cron;
}

function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

/** Action 摘要文本 */
function actionSummary(actions: ScheduleAction[]): string {
  if (!actions || actions.length === 0) return '—';
  const actors = actions.filter(a => a.type === 'RUN_ACTOR').length;
  const tasks = actions.filter(a => a.type === 'RUN_ACTOR_TASK').length;
  const parts: string[] = [];
  if (actors > 0) parts.push(`${actors} 个 Actor`);
  if (tasks > 0) parts.push(`${tasks} 个 Task`);
  return parts.join(' + ') || `${actions.length} 个动作`;
}

// ─── Hook：筛选/选择 状态管理（不变）───

function useScheduleFilters(schedules: Schedule[]) {
  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const filtered = useMemo(() => {
    if (!search) return schedules;
    const q = search.toLowerCase();
    return schedules.filter(s =>
      (s.name || '').toLowerCase().includes(q) ||
      (s.description || '').toLowerCase().includes(q),
    );
  }, [schedules, search]);

  const handleSearch = useCallback((v: string) => {
    setSearch(v);
    setSelectedRowKeys([]);
  }, []);

  return { search, handleSearch, selectedRowKeys, setSelectedRowKeys, filtered };
}

// ─── 单元格渲染函数（不变）───

function renderNameCell(
  name: string,
  record: Schedule,
  onNavigate: (path: string) => void,
) {
  return (
    <Space>
      <a onClick={() => onNavigate(`/apify/schedules/${record.id}`)} style={{ fontWeight: 500 }}>
        {name || `Schedule ${record.id?.slice(0, 8)}`}
      </a>
      {record.isExclusive && (
        <Tooltip title="排他模式：前次运行未完成则跳过">
          <Tag color="purple" style={{ fontSize: 11, lineHeight: '18px' }}>排他</Tag>
        </Tooltip>
      )}
    </Space>
  );
}

function renderActionsCell(record: Schedule) {
  return <Text type="secondary">{actionSummary(record.actions)}</Text>;
}

function renderCronCell(cron: string) {
  return (
    <Tooltip title={explainCron(cron)}>
      <Tag icon={<ClockCircleOutlined />} style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: 12 }}>
        {cron || '手动'}
      </Tag>
    </Tooltip>
  );
}

function renderSwitchCell(
  record: Schedule,
  onToggle: (schedule: Schedule, checked: boolean) => void,
) {
  return (
    <Switch
      size="small" checked={record.isEnabled}
      onChange={checked => onToggle(record, checked)}
      checkedChildren="启用" unCheckedChildren="停用"
    />
  );
}

function renderTimeCell(t: string) {
  return <Text type="secondary">{fmtTime(t)}</Text>;
}

/** 操作按钮列 */
function renderOperationCell(
  record: Schedule,
  handlers: {
    onRunNow: (schedule: Schedule) => void
    onEdit: (id: string) => void
    onDelete: (schedule: Schedule) => void
    onDuplicate: (schedule: Schedule) => void
  },
) {
  const { onRunNow, onEdit, onDelete, onDuplicate } = handlers;
  return (
    <Space size="small">
      <Tooltip title="立即运行">
        <Button type="text" size="small" icon={<PlayCircleOutlined />} onClick={() => onRunNow(record)} />
      </Tooltip>
      <Tooltip title="编辑">
        <Button type="text" size="small" icon={<EditOutlined />} onClick={() => onEdit(record.id)} />
      </Tooltip>
      <Dropdown
        menu={{
          items: [
            { key: 'duplicate', icon: <CopyOutlined />, label: '复制' },
            { key: 'export', icon: <ExportOutlined />, label: '导出 JSON' },
            { type: 'divider' },
            { key: 'delete', icon: <DeleteOutlined />, label: '删除', danger: true },
          ],
          onClick: ({ key }) => {
            if (key === 'delete') onDelete(record);
            else if (key === 'duplicate') onDuplicate(record);
            else if (key === 'export') {
              const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url; a.download = `${record.name || record.id}.json`; a.click();
              URL.revokeObjectURL(url);
            }
          },
        }}
        trigger={['click']}
      >
        <Button type="text" size="small" icon={<MoreOutlined />} />
      </Dropdown>
    </Space>
  );
}

// ─── 列配置工厂（不变）───

function createScheduleColumns(
  handlers: {
    onNavigate: (path: string) => void
    onToggle: (schedule: Schedule, checked: boolean) => void
    onRunNow: (schedule: Schedule) => void
    onEdit: (id: string) => void
    onDelete: (schedule: Schedule) => void
    onDuplicate: (schedule: Schedule) => void
  },
): ColumnsType<Schedule> {
  const { onNavigate, onToggle, onRunNow, onEdit, onDelete, onDuplicate } = handlers;

  return [
    {
      title: '名称', dataIndex: 'name', key: 'name', width: 240,
      render: (name: string, record: Schedule) => renderNameCell(name, record, onNavigate),
    },
    {
      title: '执行对象', key: 'actions', width: 160,
      render: (_, record) => renderActionsCell(record),
    },
    {
      title: 'Cron 表达式', dataIndex: 'cronExpression', key: 'cronExpression', width: 260,
      render: (cron: string) => renderCronCell(cron),
    },
    {
      title: '状态', key: 'status', width: 100,
      sorter: (a: Schedule, b: Schedule) => Number(a.isEnabled) - Number(b.isEnabled),
      render: (_, record) => renderSwitchCell(record, onToggle),
    },
    {
      title: '上次运行', dataIndex: 'lastRunAt', key: 'lastRunAt', width: 170,
      render: (t: string) => renderTimeCell(t),
    },
    {
      title: '下次运行', dataIndex: 'nextRunAt', key: 'nextRunAt', width: 170,
      render: (t: string) => renderTimeCell(t),
    },
    {
      title: '操作', key: 'action', width: 200, fixed: 'right' as const,
      render: (_, record) => renderOperationCell(record, { onRunNow, onEdit, onDelete, onDuplicate }),
    },
  ];
}

// ─── 批量操作栏（不变）───

function BatchActionBar({
  selectedCount,
  onClear,
  onBatchToggle,
  onBatchDelete,
}: {
  selectedCount: number
  onClear: () => void
  onBatchToggle: (enabled: boolean) => void
  onBatchDelete: () => void
}) {
  if (selectedCount === 0) return null;

  return (
    <Card size="small" style={{ marginBottom: 12, background: '#fafafa' }} bordered>
      <Flex justify="space-between" align="center">
        <Text>已选 {selectedCount} 项</Text>
        <Space>
          <Button size="small" onClick={() => onBatchToggle(true)}>批量启用</Button>
          <Button size="small" onClick={() => onBatchToggle(false)}>批量暂停</Button>
          <Button size="small" danger onClick={onBatchDelete}>批量删除</Button>
          <Button size="small" onClick={onClear}>取消选择</Button>
        </Space>
      </Flex>
    </Card>
  );
}

// ─── 主页面 ───

export default function SchedulesPage() {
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

  const { search, handleSearch, selectedRowKeys, setSelectedRowKeys, filtered } = useScheduleFilters(schedules);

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
          const r = await fetch(`/api/actors/${action.actorId}/runs`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ input: action.input || {} }),
          });
          const j = await r.json();
          if (j.error_code === 0) successCount++;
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

  const columns = useMemo(
    () => createScheduleColumns({
      onNavigate: navigate,
      onToggle: handleToggle,
      onRunNow: handleRunNow,
      onEdit: (id) => navigate(`/apify/schedules/${id}/edit`),
      onDelete: handleDelete,
      onDuplicate: handleDuplicate,
    }),
    [navigate, handleToggle, handleRunNow, handleDelete, handleDuplicate],
  );

  if (loading && schedules.length === 0) return <PageLoader />;

  return (
    <div style={{ padding: 24, height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 页面头部 */}
      <Flex justify="space-between" align="flex-start" style={{ marginBottom: 16 }}>
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>定时任务</Typography.Title>
          <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
            设置定期自动运行，使用 cron 表达式管理数据提取工作流。
          </Typography.Paragraph>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/schedules/new')}>
          新建定时任务
        </Button>
      </Flex>

      {/* 筛选栏 */}
      <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
        <Space>
          <Input
            prefix={<SearchOutlined />}
            placeholder="搜索定时任务..." allowClear
            value={search} onChange={e => handleSearch(e.target.value)}
            style={{ width: 280 }}
          />
        </Space>
        <Text type="secondary" style={{ fontWeight: 500 }}>{filtered.length} 个定时任务</Text>
      </Flex>

      {/* 批量操作栏 */}
      <BatchActionBar
        selectedCount={selectedRowKeys.length}
        onClear={() => setSelectedRowKeys([])}
        onBatchToggle={handleBatchToggle}
        onBatchDelete={handleBatchDelete}
      />

      {/* 表格 */}
      <Card
        style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
        styles={{ body: { flex: 1, overflow: 'auto', padding: 0 } }}
      >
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
            style: { cursor: 'pointer' },
            onDoubleClick: () => navigate(`/apify/schedules/${record.id}`),
          })}
          locale={{ emptyText: '暂无定时任务' }}
          size="middle"
        />
      </Card>
    </div>
  );
}
