'use client';

/**
 * TasksTable — 已保存任务表格（自包含：数据请求 + 筛选 + 工具栏 + 操作）
 *
 * 职责内聚：Refine useList 数据层、搜索/选择状态、批量删除、单条删除、
 * 工具栏渲染与表格展示全部在本组件内完成。
 */

import { SearchOutlined, PlusOutlined, EyeOutlined, DeleteOutlined } from '@ant-design/icons';
import { useList, useDelete, useCreate } from '@refinedev/core';
import { App, Table, Typography, Space, Flex, Input, Tag, Empty, Modal, Form, Select, Button, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { BulkActionBar, TableSkeleton } from '@/components';
import type { BulkAction } from '@/components';
import type { Actor, Task } from '@/types';

const { Text } = Typography;

/** 格式化时间 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return dayjs(t).format('YYYY-MM-DD HH:mm');
}

/** 状态标签配置 */
const STATUS_CONF: Record<string, { label: string; color: string }> = {
  SUCCEEDED: { label: '成功', color: 'success' },
  FAILED: { label: '失败', color: 'error' },
  RUNNING: { label: '运行中', color: 'processing' },
  PENDING: { label: '等待中', color: 'warning' },
  READY: { label: '就绪', color: 'default' },
  ABORTED: { label: '已中止', color: 'default' },
  TIMEOUT: { label: '超时', color: 'error' },
};

// ── 表格组件 ──

interface TasksTableProps {
  /** 传入 actorId 时仅显示该执行器的任务（actor 详情子页） */
  actorId?: string
}

export function TasksTable({ actorId }: TasksTableProps = {}) {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();

  // ── Refine useList：获取任务列表（全局 / 按 actor 过滤） ──
  const { query: __q, result: __r } = useList<Task>({
    resource: 'tasks',
    pagination: { mode: 'off' },
    filters: actorId ? [{ field: 'actorId', operator: 'eq', value: actorId }] : undefined,
  });
  const { isLoading, refetch } = __q ?? {};
  const tasks = (__r?.data ?? []) as Task[];
  const loading = isLoading;

  // ── Refine useDelete / useCreate ──
  const { mutateAsync: deleteTask } = useDelete();
  const { mutateAsync: createTask } = useCreate();

  // ── 执行器列表（新建任务选择用） ──
  const { result: actorsResult } = useList<Actor>({
    resource: 'actors',
    pagination: { pageSize: 200, currentPage: 1 },
  });
  const actorOptions = (actorsResult?.data ?? []).map((a: Actor) => ({
    value: a.id,
    label: a.name || a.id,
  }));

  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm] = Form.useForm();

  /** 搜索过滤（名称/执行器/ID） */
  const filtered = useMemo(() => {
    if (!search) return tasks;
    const q = search.toLowerCase();
    return tasks.filter(
      (t: Task) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.actorName || '').toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q),
    );
  }, [tasks, search]);

  /** 批量删除 */
  const handleBatchDelete = useCallback(async () => {
    const count = selectedRowKeys.length;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${count} 个任务吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await deleteTask({ resource: 'tasks', id: id as string, successNotification: false });
            success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个任务`);
        setSelectedRowKeys([]);
        refetch();
      },
    });
  }, [selectedRowKeys, deleteTask, modal, message, refetch]);

  /** 单个删除 */
  const handleDelete = useCallback((record: Task) => {
    modal.confirm({
      title: '删除任务',
      content: `确定删除「${record.name || record.id}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteTask({ resource: 'tasks', id: record.id, successNotification: false });
          message.success('已删除');
          refetch();
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [deleteTask, message, modal, refetch]);

  const bulkActions: BulkAction[] = useMemo(() => [
    { label: '批量删除', onClick: handleBatchDelete, danger: true },
  ], [handleBatchDelete]);

  /** 新建任务 */
  const handleCreateSubmit = useCallback(async () => {
    try {
      const values = await createForm.validateFields();
      let input: Record<string, unknown> = {};
      if (values.inputJson && values.inputJson.trim()) {
        input = JSON.parse(values.inputJson);
      }
      await createTask({
        resource: 'tasks',
        values: {
          name: values.name,
          description: values.description ?? '',
          actorId: values.actorId,
          input,
        },
        successNotification: false,
      });
      message.success('任务已创建');
      setCreateOpen(false);
      createForm.resetFields();
      refetch();
    } catch (err: any) {
      if (err?.errorFields) {
        message.error('请填写必填项');
      } else if (err instanceof SyntaxError) {
        message.error('输入 JSON 格式不正确');
      } else {
        message.error(err?.message || '创建失败');
      }
    }
  }, [createForm, createTask, message, refetch]);

  /** 列定义 */
  const columns: ColumnsType<Task> = useMemo(() => [
    {
      title: '名称',
      key: 'name',
      width: 260,
      sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
      render: (_, record) => (
        <a onClick={() => navigate(`/apify/actors/tasks/${record.id}`)} className="font-medium">
          {record.name || <Text type="secondary">未命名</Text>}
        </a>
      ),
    },
    {
      title: '执行器',
      key: 'actorName',
      width: 200,
      sorter: (a, b) => (a.actorName || '').localeCompare(b.actorName || ''),
      render: (_, record) => (
        <Text type="secondary">{record.actorName || '—'}</Text>
      ),
    },
    {
      title: '上次运行',
      dataIndex: 'lastRunAt',
      key: 'lastRunAt',
      width: 170,
      sorter: (a, b) => (a.lastRunAt || '').localeCompare(b.lastRunAt || ''),
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (v: string) => v ? <Text type="secondary" ellipsis>{v}</Text> : <Text type="secondary">—</Text>,
    },
    {
      title: '运行状态',
      dataIndex: 'lastRunStatus',
      key: 'lastRunStatus',
      width: 110,
      sorter: (a, b) => (a.lastRunStatus || '').localeCompare(b.lastRunStatus || ''),
      render: (status: string) => {
        const conf = STATUS_CONF[status] || { label: status || '就绪', color: 'default' };
        return <Tag color={conf.color}>{conf.label}</Tag>;
      },
    },
    {
      title: '运行次数',
      dataIndex: 'totalRuns',
      key: 'totalRuns',
      width: 90,
      align: 'right',
      sorter: (a, b) => (a.totalRuns || 0) - (b.totalRuns || 0),
      render: (v: number) => <Text className="tabular-nums">{v ?? 0}</Text>,
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      sorter: (a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''),
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '修改时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 170,
      sorter: (a, b) => (a.modifiedAt || '').localeCompare(b.modifiedAt || ''),
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '操作',
      key: 'action',
      width: 140,
      fixed: 'right',
      render: (_, record) => (
        <Space size={2} onClick={e => e.stopPropagation()}>
          <Tooltip title="查看详情">
            <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => navigate(`/apify/actors/tasks/${record.id}`)}>查看</Button>
          </Tooltip>
          <Tooltip title="删除任务">
            <Button type="text" size="small" icon={<DeleteOutlined />} danger onClick={() => handleDelete(record)}>删除</Button>
          </Tooltip>
        </Space>
      ),
    },
  ], [navigate, handleDelete]);

  if (loading) return <TableSkeleton />;

  return (
    <div className="flex flex-col gap-2">
      {/* 工具栏 */}
      <Flex justify="space-between" align="center" wrap className="gap-2">
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder="搜索任务名称或执行器..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-[260px]"
            allowClear
          />
          <BulkActionBar
            selectedCount={selectedRowKeys.length}
            onClear={() => setSelectedRowKeys([])}
            actions={bulkActions}
          />
        </Space>
        <Space>
          <Text type="secondary" className="font-medium">
            {filtered.length} 个任务
          </Text>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            新建任务
          </Button>
        </Space>
      </Flex>

      <Table<Task>
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        scroll={{ x: 'max-content' }}
        size="small"
        pagination={{
          defaultPageSize: 20,
          pageSizeOptions: [10, 20, 50, 100],
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total) => `共 ${total} 条`,
        }}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys) => setSelectedRowKeys(keys),
        }}
        onRow={(record) => ({
          className: 'cursor-pointer',
          onClick: () => navigate(`/apify/actors/tasks/${record.id}`),
        })}
        locale={{ emptyText: <Empty description="暂无任务" /> }}
      />

      {/* 新建任务弹窗 */}
      <Modal
        title="新建任务"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={handleCreateSubmit}
        okText="创建"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={createForm} layout="vertical" preserve={false}>
          <Form.Item name="name" label="任务名称" rules={[{ required: true, message: '请输入任务名称' }]}>
            <Input placeholder="例如: 每日招标公告采集" />
          </Form.Item>

          <Form.Item name="description" label="描述">
            <Input placeholder="可选" />
          </Form.Item>

          <Form.Item name="actorId" label="执行器" rules={[{ required: true, message: '请选择执行器' }]}>
            <Select
              options={actorOptions}
              placeholder="选择要保存配置的执行器"
              showSearch
            />
          </Form.Item>

          <Form.Item name="inputJson" label="输入参数 (JSON)" extra="将作为运行时的输入保存，可留空">
            <Input.TextArea
              rows={6}
              placeholder={'{\n  "startPage": 1,\n  "endPage": 2\n}'}
              className="font-mono text-[13px]"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
