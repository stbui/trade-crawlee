'use client';

/**
 * Apify 全局 Integrations 页 — antd 重构
 *
 * 展示所有 Webhooks，支持搜索、创建、编辑、删除、开关状态
 */

import { PlusOutlined, SearchOutlined, LinkOutlined } from '@ant-design/icons';
import {
  App, Button, Input, Select, Table, Tag, Modal, Form, Switch, Space, Card, Typography, Row, Col, Spin, Empty,
} from 'antd';
import type { TableProps } from 'antd';
import { useState, useEffect, useCallback } from 'react';

import { useList, useCreate, useUpdate, useDelete } from '@refinedev/core';
import type { Webhook } from '@/types';

const { Text, Title, Paragraph } = Typography;

/** 事件类型选项 */
const EVENT_OPTIONS = [
  { value: 'RUN.FINISHED', label: '运行完成时' },
  { value: 'RUN.SUCCEEDED', label: '运行成功时' },
  { value: 'RUN.FAILED', label: '运行失败时' },
  { value: 'ACTOR.BUILD', label: '构建完成时' },
];

/** 状态标签颜色 */
function statusTag(isEnabled: boolean) {
  return isEnabled
    ? <Tag color="green">活跃</Tag>
    : <Tag color="default">已停用</Tag>;
}

const eventLabel: Record<string, string> = {
  'RUN.FINISHED': '运行完成',
  'RUN.SUCCEEDED': '运行成功',
  'RUN.FAILED': '运行失败',
  'ACTOR.BUILD': '构建完成',
};

export default function IntegrationsPage() {
  const { message } = App.useApp();
  const { query: q, result: r } = useList({ resource: 'webhooks', pagination: { mode: 'off' } });
  const { mutateAsync: createWebhook } = useCreate();
  const { mutateAsync: updateWebhook } = useUpdate();
  const { mutateAsync: deleteWebhookFn } = useDelete();
  const webhooks = (r?.data ?? []) as Webhook[];
  const loading = q?.isLoading ?? false;

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm();

  // 过滤
  const filtered = !search ? webhooks : webhooks.filter(w =>
    w.name.toLowerCase().includes(search.toLowerCase()) ||
    w.actorId.toLowerCase().includes(search.toLowerCase()) ||
    w.requestUrl.toLowerCase().includes(search.toLowerCase()),
  );

  // 打开创建弹窗
  const openCreate = () => {
    setEditingId(null);
    form.resetFields();
    setModalOpen(true);
  };

  // 打开编辑弹窗
  const openEdit = (w: Webhook) => {
    setEditingId(w.id);
    form.setFieldsValue({
      name: w.name,
      actorId: w.actorId,
      eventType: w.eventType,
      requestUrl: w.requestUrl,
      requestMethod: w.requestMethod || 'POST',
      isEnabled: w.isEnabled,
    });
    setModalOpen(true);
  };

  // 提交表单
  const handleSubmit = async () => {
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
    } catch (err: any) {
      if (err?.message) message.error(err.message);
    }
  };

  // 删除确认
  const handleDelete = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '删除后该 Webhook 将停止工作，确定要删除吗？',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteWebhookFn({ resource: 'webhooks', id });
          message.success('已删除');
        } catch (err: any) {
          message.error(err?.message || '删除失败');
        }
      },
    });
  };

  // 开关状态
  const handleToggle = async (w: Webhook, enabled: boolean) => {
    try {
      await updateWebhook({ resource: 'webhooks', id: w.id, values: { ...w, isEnabled: enabled } });
      message.success(enabled ? '已启用' : '已停用');
    } catch (err: any) {
      message.error(err?.message || '操作失败');
    }
  };

  const columns: TableProps<Webhook>['columns'] = [
    {
      title: '名称', dataIndex: 'name', key: 'name', width: 200,
      render: (name: string, record) => (
        <Button type="link" style={{ padding: 0, fontWeight: 500 }} onClick={() => openEdit(record)}>
          {name || '未命名'}
        </Button>
      ),
    },
    {
      title: '事件', dataIndex: 'eventType', key: 'eventType', width: 140,
      render: (v: string) => <Text type="secondary">{eventLabel[v] || v}</Text>,
    },
    {
      title: '执行器', dataIndex: 'actorId', key: 'actorId', width: 160,
      render: (v: string) => <Text type="secondary" ellipsis style={{ maxWidth: 150 }}>{v || '全部'}</Text>,
    },
    {
      title: '目标地址', dataIndex: 'requestUrl', key: 'requestUrl', ellipsis: true,
      render: (url: string) => url ? (
        <Text type="secondary" ellipsis style={{ maxWidth: 220 }}>
          <LinkOutlined style={{ marginRight: 4 }} />{url}
        </Text>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: '调用次数', dataIndex: 'callCount', key: 'callCount', width: 100, className: 'right',
      render: (v: number) => <Text>{v ?? 0}</Text>,
    },
    {
      title: '状态', dataIndex: 'isEnabled', key: 'isEnabled', width: 100,
      render: (_, record) => statusTag(record.isEnabled),
    },
    {
      title: '操作', key: 'action', width: 160,
      render: (_, record) => (
        <Space size="small">
          <Switch
            size="small"
            checked={record.isEnabled}
            onChange={(checked) => handleToggle(record, checked)}
          />
          <Button size="small" onClick={() => openEdit(record)}>编辑</Button>
          <Button size="small" danger onClick={() => handleDelete(record.id)}>删除</Button>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ background: '#fff', minHeight: '100%' }}>
      {/* 页面头部 */}
      <div style={{ padding: '2.4rem 3.2rem 0' }}>
        <Row justify="space-between" align="middle" style={{ marginBottom: 4 }}>
          <Col>
            <Title level={4} style={{ fontWeight: 650, marginBottom: 4 }}>集成</Title>
            <Paragraph type="secondary" style={{ marginBottom: 0 }}>
              管理 Webhook 和外部服务集成，将执行器连接到 Slack、企业微信等通知渠道。
            </Paragraph>
          </Col>
          <Col>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              创建集成
            </Button>
          </Col>
        </Row>
      </div>

      {/* 筛选栏 */}
      <div style={{ padding: '1.6rem 3.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Input
          placeholder="搜索集成..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: 280 }}
          allowClear
        />
        <Text type="secondary">{filtered.length} 个集成</Text>
      </div>

      {/* 表格 */}
      <div style={{ padding: '0 3.2rem 2.4rem' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '6rem 0' }}><Spin size="large" /></div>
        ) : filtered.length === 0 && webhooks.length > 0 ? (
          <Empty description="未找到匹配的集成" />
        ) : (
          <Table
            dataSource={filtered}
            columns={columns}
            rowKey="id"
            pagination={{ pageSize: 20, showSizeChanger: true, showTotal: t => `共 ${t} 条` }}
            locale={{ emptyText: <Empty description="暂无集成，点击上方按钮创建一个" /> }}
            scroll={{ x: 900 }}
          />
        )}
      </div>

      {/* 创建/编辑弹窗 */}
      <Modal
        title={editingId ? '编辑集成' : '创建集成'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        confirmLoading={false}
        okText={editingId ? '保存' : '创建'}
        destroyOnClose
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
            <Select options={[
              { value: 'POST', label: 'POST' },
              { value: 'GET', label: 'GET' },
              { value: 'PUT', label: 'PUT' },
            ]} />
          </Form.Item>

          <Form.Item name="isEnabled" label="状态" valuePropName="checked">
            <Switch checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
