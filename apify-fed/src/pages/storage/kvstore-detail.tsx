'use client';

/**
 * Apify Key-Value Store 详情页 — antd v6
 *
 * Key 列表（Table）+ New key 弹窗 + 删除
 */

import {
  ArrowLeftOutlined, PlusOutlined, DeleteOutlined, KeyOutlined,
  CopyOutlined,
} from '@ant-design/icons';
import {
  App, Card, Typography, Button, Space, Flex, Tag, Row, Col,
  Modal, Input, Select, Empty, Table, Result, Tooltip, Form,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router';

import PageLoader from '@/components/page-loader';

const { Text, Title } = Typography;
const { TextArea } = Input;

/** 格式化时间 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

interface KvEntry {
  key: string;
  value: unknown;
  contentType?: string;
  createdAt?: string;
  updatedAt?: string;
}

export default function KvStoreDetailPage() {
  const { storageId: id } = useParams<{ storageId: string }>();
  const navigate = useNavigate();
  const { message, modal: appModal } = App.useApp();

  const [entries, setEntries] = useState<KvEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newKeyModal, setNewKeyModal] = useState(false);
  const [newKeyForm] = Form.useForm();

  // 加载数据
  const loadData = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    fetch(`/api/kv-stores/${id}`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0) {
          setEntries(j.data?.items || []);
        } else {
          setError(j.msg || '加载失败');
        }
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message || '网络请求失败，请稍后重试');
        setLoading(false);
      });
  }, [id]);

  useEffect(() => { loadData(); }, [loadData]);

  // 计算存储大小
  const totalBytes = useMemo(() => {
    if (entries.length === 0) return 0;
    return entries.reduce((sum, e) => {
      const str = typeof e.value === 'string' ? e.value : JSON.stringify(e.value);
      return sum + new Blob([str]).size;
    }, 0);
  }, [entries]);

  function fmtBytes(bytes: number): string {
    if (!bytes || bytes === 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  // 创建新 key
  const handleNewKey = useCallback(async () => {
    try {
      const values = await newKeyForm.validateFields();
      const r = await fetch('/api/kv-stores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: id,
          storeName: id,
          key: values.key,
          value: values.value,
          contentType: values.contentType || 'json',
        }),
      });
      const j = await r.json();
      if (j.error_code === 0) {
        message.success('Key 已创建');
        setNewKeyModal(false);
        newKeyForm.resetFields();
        loadData();
      } else {
        message.error(j.msg || '创建失败');
      }
    } catch { /* form validation */ }
  }, [id, message, newKeyForm, loadData]);

  // 删除 key
  const handleDeleteKey = useCallback((key: string) => {
    appModal.confirm({
      title: '删除 Key',
      content: `确定删除 key "${key}" 吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        const r = await fetch(`/api/kv-stores/${id}?key=${encodeURIComponent(key)}`, {
          method: 'DELETE',
        });
        const j = await r.json();
        if (j.error_code === 0) {
          message.success('已删除');
          setEntries(prev => prev.filter(e => e.key !== key));
        } else {
          message.error(j.msg || '删除失败');
        }
      },
    });
  }, [id, message, appModal]);

  // 复制值
  const handleCopy = useCallback((val: string) => {
    navigator.clipboard.writeText(val);
    message.success('已复制到剪贴板');
  }, [message]);

  // 删除整个 store
  const handleDeleteStore = useCallback(() => {
    if (!id) return;
    appModal.confirm({
      title: '删除 KV Store',
      content: '删除后所有数据将永久丢失，此操作不可撤销。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        const r = await fetch(`/api/kv-stores/${id}`, { method: 'DELETE' });
        const j = await r.json();
        if (j.error_code === 0) {
          message.success('已删除');
          navigate('/apify/storage');
        } else {
          message.error(j.msg || '删除失败');
        }
      },
    });
  }, [id, message, appModal, navigate]);

  // 列定义
  const columns: ColumnsType<KvEntry> = useMemo(() => [
    {
      title: 'Key',
      dataIndex: 'key',
      key: 'key',
      width: 260,
      render: (key: string) => <Text code strong>{key}</Text>,
    },
    {
      title: 'Content Type',
      dataIndex: 'contentType',
      key: 'contentType',
      width: 120,
      render: (ct: string) => <Tag>{ct || 'text'}</Tag>,
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 170,
      render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
    },
    {
      title: '值预览',
      key: 'value',
      ellipsis: true,
      render: (_, record) => {
        const valStr = typeof record.value === 'string'
          ? record.value
          : JSON.stringify(record.value);
        return (
          <Tooltip title={valStr.length > 200 ? valStr.slice(0, 500) : valStr}>
            <Text code style={{ fontSize: 12, maxWidth: 300 }} ellipsis>
              {valStr.slice(0, 150)}
            </Text>
          </Tooltip>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 80,
      fixed: 'right',
      render: (_, record) => {
        const valStr = typeof record.value === 'string'
          ? record.value
          : JSON.stringify(record.value, null, 2);
        return (
          <Space>
            <Button
              type="text"
              size="small"
              icon={<CopyOutlined />}
              onClick={(e) => { e.stopPropagation(); handleCopy(valStr); }}
            />
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={(e) => { e.stopPropagation(); handleDeleteKey(record.key); }}
            />
          </Space>
        );
      },
    },
  ], [handleCopy, handleDeleteKey]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  /* ---- 加载态 / 错误态 / 空态 ---- */
  if (loading) return <PageLoader />;
  if (error) {
    return (
      <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/storage/kv-stores')} style={{ marginBottom: '1.6rem' }} />
        <Result
          status="error"
          title="加载失败"
          subTitle={error}
          extra={<Button type="primary" onClick={loadData}>重试</Button>}
        />
      </Card>
    );
  }

  return (
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      {/* Header */}
      <Flex justify="space-between" align="flex-start" style={{ marginBottom: '1.6rem' }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/storage/kv-stores')} type="text" />
          <div>
            <Space>
              <Title level={4} style={{ margin: 0 }}>
                Key-Value Store {id?.slice(0, 12)}...
              </Title>
              <Tag icon={<KeyOutlined />} color="purple">默认 KV 存储</Tag>
            </Space>
            <div>
              <Text code style={{ fontSize: 12 }}>{id}</Text>
            </div>
          </div>
        </Space>
        <Space>
          <Button onClick={() => {
            navigator.clipboard?.writeText(`${origin}/api/kv-stores/${id}`);
            message.success('分享链接已复制');
          }}>
            分享
          </Button>
          <Button onClick={() => window.open(`${origin}/api/kv-stores/${id}`, '_blank')}>
            API
          </Button>
          <Button icon={<PlusOutlined />} onClick={() => setNewKeyModal(true)}>
            新建 Key
          </Button>
          <Button danger icon={<DeleteOutlined />} onClick={handleDeleteStore}>删除</Button>
        </Space>
      </Flex>

      {/* 统计卡片 */}
      <Row gutter={[12, 12]} style={{ marginBottom: '2.4rem' }}>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Text type="secondary" style={{ fontSize: 12 }}>Keys</Text>
            <div style={{ fontSize: 24, fontWeight: 600 }}>{entries.length}</div>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Text type="secondary" style={{ fontSize: 12 }}>大小</Text>
            <div style={{ fontSize: 24, fontWeight: 600 }}>{fmtBytes(totalBytes)}</div>
          </Card>
        </Col>
      </Row>

      {/* Keys 列表 — Table */}
      <Title level={5} style={{ marginBottom: 12 }}>
        Keys（{entries.length}）
      </Title>

      {entries.length === 0 ? (
        <Card><Empty description="暂无数据" /></Card>
      ) : (
        <Table<KvEntry>
          rowKey="key"
          columns={columns}
          dataSource={entries}
          size="small"
          scroll={{ x: 'max-content' }}
          expandable={{
            expandedRowRender: (record) => {
              const valStr = typeof record.value === 'string'
                ? record.value
                : JSON.stringify(record.value, null, 2);
              return (
                <pre style={{
                  background: '#f5f5f5', border: '1px solid #e6e8ea',
                  borderRadius: 6, padding: 12,
                  fontFamily: 'IBM Plex Mono, monospace', fontSize: 12,
                  maxHeight: 400, overflow: 'auto', margin: 0,
                  whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                }}>
                  {valStr}
                </pre>
              );
            },
            rowExpandable: () => true,
          }}
          pagination={{
            defaultPageSize: 20,
            pageSizeOptions: [10, 20, 50, 100],
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `共 ${total} 条`,
          }}
          locale={{ emptyText: <Empty description="暂无 Key" /> }}
        />
      )}

      {/* New Key 弹窗 */}
      <Modal
        title="新建 Key"
        open={newKeyModal}
        onOk={handleNewKey}
        onCancel={() => { setNewKeyModal(false); newKeyForm.resetFields(); }}
        okText="创建"
        cancelText="取消"
      >
        <Form form={newKeyForm} layout="vertical" initialValues={{ contentType: 'json' }}>
          <Form.Item name="key" label="Key" rules={[{ required: true, message: '请输入 Key 名称' }]}>
            <Input placeholder="my-key-name" />
          </Form.Item>
          <Form.Item name="contentType" label="Content Type">
            <Select
              options={[
                { value: 'json', label: 'JSON' },
                { value: 'text', label: '文本' },
                { value: 'binary', label: '二进制' },
              ]}
            />
          </Form.Item>
          <Form.Item name="value" label="Value">
            <TextArea rows={5} placeholder='{"key": "value"}' style={{ fontFamily: 'monospace' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
