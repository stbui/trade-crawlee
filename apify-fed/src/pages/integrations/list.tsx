'use client';

/**
 * IntegrationsTable — Webhook 集成表格（自包含：数据请求 + 筛选 + 批量操作 + 创建/编辑/删除）
 *
 * 职责内聚（对齐 RunsTable）：Refine useList 数据层、搜索/状态筛选/选择状态、
 * 批量删除、创建/编辑弹窗、删除确认、启用开关、工具栏渲染与表格展示。
 */

import { PlusOutlined, SearchOutlined, LinkOutlined } from '@ant-design/icons';
import {
  App, Button, Input, Select, Table, Tag, Modal, Form, Switch, Space, Typography, Empty, Flex, Tooltip,
} from 'antd';
import type { TableProps } from 'antd';
import dayjs from 'dayjs';
import { useState, useMemo, useCallback } from 'react';

import { useList, useCreate, useUpdate, useDelete } from '@refinedev/core';
import { TableSkeleton } from '@/components';
import type { Webhook } from '@/types';

const { Text } = Typography;

/** 事件类型选项 */
const EVENT_OPTIONS = [
  { value: 'RUN.FINISHED', label: '运行完成时' },
  { value: 'RUN.SUCCEEDED', label: '运行成功时' },
  { value: 'RUN.FAILED', label: '运行失败时' },
  { value: 'ACTOR.BUILD', label: '构建完成时' },
];

/** 请求方式选项 */
const METHOD_OPTIONS = [
  { value: 'POST', label: 'POST' },
  { value: 'GET', label: 'GET' },
  { value: 'PUT', label: 'PUT' },
];

/** 事件显示名 */
const EVENT_LABELS: Record<string, string> = {
  'RUN.FINISHED': '运行完成',
  'RUN.SUCCEEDED': '运行成功',
  'RUN.FAILED': '运行失败',
  'ACTOR.BUILD': '构建完成',
};

/** 状态筛选选项 */
const STATUS_FILTERS = [
  { value: '', label: '全部状态' },
  { value: 'enabled', label: '活跃' },
  { value: 'disabled', label: '已停用' },
];

/** 状态标签 */
function statusTag(isEnabled: boolean) {
  return isEnabled
    ? <Tag color="green">活跃</Tag>
    : <Tag color="default">已停用</Tag>;
}

/** 时间格式化 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return dayjs(t).format('YYYY-MM-DD HH:mm');
}

interface IntegrationsTableProps {
  /** 传入 actorId 时仅显示该执行器的 Webhook（actor 详情子页） */
  actorId?: string
}

export function IntegrationsTable({ actorId }: IntegrationsTableProps = {}) {
  const { message, modal } = App.useApp();
  const { query: q, result: r } = useList({
    resource: 'webhooks',
    pagination: { mode: 'off' },
    filters: actorId ? [{ field: 'actorId', operator: 'eq', value: actorId }] : undefined,
  });
  const refetch = q?.refetch ?? (() => { });
  const { mutateAsync: createWebhook } = useCreate();
  const { mutateAsync: updateWebhook } = useUpdate();
  const { mutateAsync: deleteWebhookFn } = useDelete();
  const webhooks = (r?.data ?? []) as Webhook[];
  const loading = q?.isLoading ?? false;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm();

  /** 名称/执行器/地址 + 状态 过滤 */
  const filtered = useMemo(() => {
    let list = webhooks;
    if (statusFilter === 'enabled') list = list.filter(w => w.isEnabled);
    else if (statusFilter === 'disabled') list = list.filter(w => !w.isEnabled);
    if (search) {
      const s = search.toLowerCase();
      list = list.filter(w =>
        w.name.toLowerCase().includes(s) ||
        w.actorId.toLowerCase().includes(s) ||
        w.requestUrl.toLowerCase().includes(s),
      );
    }
    return list;
  }, [webhooks, search, statusFilter]);

  /** 打开创建弹窗 */
  const openCreate = useCallback(() => {
    setEditingId(null);
    form.resetFields();
    setModalOpen(true);
  }, [form]);

  /** 打开编辑弹窗 */
  const openEdit = useCallback((w: Webhook) => {
    setEditingId(w.id);
    form.setFieldsValue({
      name: w.name,
      actorId: w.actorId,
      eventType: w.eventTypes?.[0],
      requestUrl: w.requestUrl,
      requestMethod: w.requestMethod ?? 'POST',
      isEnabled: w.isEnabled,
    });
    setModalOpen(true);
  }, [form]);

  /** 提交表单（创建/编辑共用） */
  const handleSubmit = useCallback(async () => {
    try {
      const values = await form.validateFields();
      if (editingId) {
        await updateWebhook({ resource: 'webhooks', id: editingId, values });
        message.success('集成已更新');
      } else {
        await createWebhook({ resource: 'webhooks', values });
        message.success('集成已创建');
      }
      setModalOpen(false);
      refetch();
    } catch (err: any) {
      if (err?.message) message.error(err.message);
    }
  }, [form, editingId, createWebhook, updateWebhook, message, refetch]);

  /** 删除确认 */
  const handleDelete = useCallback((id: string) => {
    modal.confirm({
      title: '确认删除',
      content: '删除后该 Webhook 将停止工作，确定要删除吗？',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteWebhookFn({ resource: 'webhooks', id });
          message.success('已删除');
          refetch();
        } catch (err: any) {
          message.error(err?.message || '删除失败');
        }
      },
    });
  }, [modal, deleteWebhookFn, message, refetch]);

  /** 开关状态（只提交状态字段，避免全量展开） */
  const handleToggle = useCallback(async (w: Webhook, enabled: boolean) => {
    try {
      await updateWebhook({ resource: 'webhooks', id: w.id, values: { isEnabled: enabled } });
      message.success(enabled ? '已启用' : '已停用');
      refetch();
    } catch (err: any) {
      message.error(err?.message || '操作失败');
    }
  }, [updateWebhook, message, refetch]);

  /** 批量删除 */
  const handleBatchDelete = useCallback(() => {
    const count = selectedKeys.length;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${count} 个集成吗？删除后 Webhook 将停止工作。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedKeys) {
          try {
            await deleteWebhookFn({ resource: 'webhooks', id: id as string, successNotification: false });
            success++;
          } catch { /* 忽略单条失败 */ }
        }
        message.success(`已删除 ${success} 个集成`);
        setSelectedKeys([]);
        refetch();
      },
    });
  }, [selectedKeys, deleteWebhookFn, modal, message, refetch]);

  const columns: TableProps<Webhook>['columns'] = useMemo(() => [
    {
      title: '名称', dataIndex: 'name', key: 'name', width: 200,
      render: (name: string, record) => (
        <Button type="link" className="p-0 font-medium" onClick={() => openEdit(record)}>
          {name || '未命名'}
        </Button>
      ),
    },
    {
      title: '事件', key: 'eventType', width: 140,
      render: (_, record) => <Text type="secondary">{EVENT_LABELS[record.eventTypes?.[0] || ''] || record.eventTypes?.[0] || '—'}</Text>,
    },
    {
      title: '执行器', dataIndex: 'actorId', key: 'actorId', width: 160,
      render: (v: string) => <Text type="secondary" ellipsis className="max-w-[150px]">{v || '全部'}</Text>,
    },
    {
      title: '目标地址', dataIndex: 'requestUrl', key: 'requestUrl', ellipsis: true,
      render: (url: string) => url ? (
        <Text type="secondary" ellipsis className="max-w-[220px]">
          <LinkOutlined className="mr-1" />{url}
        </Text>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: '调用次数', dataIndex: 'callCount', key: 'callCount', width: 100, className: 'right',
      render: (v: number) => <Text>{v ?? 0}</Text>,
    },
    {
      title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 150,
      render: (v: string) => <Text type="secondary">{fmtTime(v)}</Text>,
    },
    {
      title: '状态', dataIndex: 'isEnabled', key: 'isEnabled', width: 100,
      render: (_, record) => statusTag(record.isEnabled),
    },
    {
      title: '操作', key: 'action', width: 170, fixed: 'right',
      render: (_, record) => (
        <Space size={2} onClick={e => e.stopPropagation()}>
          <Tooltip title="编辑">
            <Button type="text" size="small" onClick={() => openEdit(record)}>编辑</Button>
          </Tooltip>
          <Tooltip title="删除">
            <Button type="text" size="small" danger onClick={() => handleDelete(record.id)}>删除</Button>
          </Tooltip>
          <Switch
            size="small"
            checked={record.isEnabled}
            onChange={(checked) => handleToggle(record, checked)}
          />
        </Space>
      ),
    },
  ], [openEdit, handleToggle, handleDelete]);

  return (
    <div className="flex flex-col gap-2">
      {/* 工具栏（对齐 RunsTable） */}
      <Flex justify="space-between" align="center" wrap className="gap-2">
        <Space wrap>
          <Input
            placeholder="搜索集成..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-[220px]"
            allowClear
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_FILTERS}
            className="w-[110px]"
          />
          {selectedKeys.length > 0 && (
            <Space>
              <Button size="small" danger onClick={handleBatchDelete}>批量删除</Button>
              <Button size="small" onClick={() => setSelectedKeys([])}>取消选择</Button>
            </Space>
          )}
        </Space>
        <Space>
          <Text type="secondary" className="font-medium">{filtered.length} 个集成</Text>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>创建集成</Button>
        </Space>
      </Flex>

      {/* 表格 */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : filtered.length === 0 && webhooks.length > 0 ? (
        <Empty description="未找到匹配的集成" />
      ) : (
        <Table
          dataSource={filtered}
          columns={columns}
          rowKey="id"
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            defaultPageSize: 20, pageSizeOptions: [10, 20, 50, 100],
            showSizeChanger: true, showQuickJumper: true, showTotal: t => `共 ${t} 条`,
          }}
          rowSelection={{
            selectedRowKeys: selectedKeys,
            onChange: (keys) => setSelectedKeys(keys),
          }}
          onRow={(record) => ({
            className: 'cursor-pointer',
            onClick: () => openEdit(record),
          })}
          locale={{ emptyText: <Empty description="暂无集成，点击右上角创建一个" /> }}
        />
      )}

      {/* 创建/编辑弹窗 */}
      <Modal
        title={editingId ? '编辑集成' : '创建集成'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        okText={editingId ? '保存' : '创建'}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input placeholder="例如: Slack 通知" />
          </Form.Item>

          <Form.Item name="eventType" label="触发事件" rules={[{ required: true, message: '请选择事件' }]}>
            <Select options={EVENT_OPTIONS} placeholder="选择触发事件" />
          </Form.Item>

          <Form.Item name="actorId" label="执行器" rules={[{ required: true, message: '请输入执行器 ID' }]}>
            <Input placeholder="执行器 ID，或留空表示全部" />
          </Form.Item>

          <Form.Item name="requestUrl" label="Webhook 地址" rules={[{ required: true, message: '请输入 Webhook 地址' }]}>
            <Input placeholder="https://hooks.example.com/webhook" />
          </Form.Item>

          <Form.Item name="requestMethod" label="请求方式">
            <Select options={METHOD_OPTIONS} />
          </Form.Item>

          <Form.Item name="isEnabled" label="状态" valuePropName="checked">
            <Switch checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
