'use client';

/**
 * Run Detail — Storage 子页（antd v6 重构）
 *
 * Subtabs: 数据集 / 键值存储 / 请求队列
 * 数据集内含：属性信息 + 导出区域
 */

import {
  DownloadOutlined, LinkOutlined,
} from '@ant-design/icons';
import { App, Card, Typography, Button, Space, Segmented, Descriptions, Tooltip, Flex } from 'antd';
import { useState } from 'react';

import type { Run } from '@/types';

const { Text } = Typography;

/* ================================================================
   工具函数
   ================================================================ */

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const EXPORT_FORMATS = ['JSON', 'CSV', 'XML', 'Excel', 'HTML Table', 'RSS', 'JSONL'];

/* ================================================================
   组件
   ================================================================ */

interface StorageTabProps {
  datasetId: string
  datasetTotal: number
  run: Run | null
}

export function Storage({ datasetId, datasetTotal, run }: StorageTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<string>('dataset');
  const [exportView, setExportView] = useState<string>('overview');
  const [format, setFormat] = useState('json');
  const { message } = App.useApp();

  const storage = (run as any)?.storage || {};
  const dsStorageBytes = (storage.datasetStorageBytes as number) ?? 0;
  const dsReads = (storage.datasetReads as number) ?? 0;
  const kvKeyCount = (storage.kvStoreKeyCount as number) ?? 0;
  const kvKeys = (storage.kvStoreKeys as Array<{ key: string; contentType: string }>) || [];
  const rqPending = (storage.requestQueuePending as number) ?? 0;
  const rqHandled = (storage.requestQueueHandled as number) ?? 0;
  const rqFailed = (storage.requestQueueFailed as number) ?? 0;
  const rqTotal = (storage.requestQueueTotal as number) ?? (rqPending + rqHandled + rqFailed);

  const buildExportUrl = (fmt: string, view?: string) => {
    const params = new URLSearchParams({ format: fmt.toLowerCase() });
    if (view) params.set('view', view);
    return `/api/datasets/${datasetId}/export?${params.toString()}`;
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success('已复制到剪贴板');
    } catch {
      message.error('复制失败');
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div>
      {/* 说明文字 */}
      <Text type="secondary" style={{ display: 'block', marginBottom: '1.2rem', lineHeight: 1.5 }}>
        执行器使用存储来保存数据。可从此处下载数据或通过 API 访问。{' '}
        <Typography.Link href="https://docs.apify.com/platform/storage" target="_blank">了解更多</Typography.Link>
      </Text>

      {/* SubTab — Segmented 切换 */}
      <Segmented
        value={activeSubTab}
        onChange={(v) => setActiveSubTab(v as string)}
        options={[
          { value: 'dataset', label: '数据集' },
          { value: 'kv', label: '键值存储' },
          { value: 'queue', label: '请求队列' },
        ]}
        style={{ marginBottom: '2rem' }}
      />

      {/* ===== 数据集面板 ===== */}
      {activeSubTab === 'dataset' && datasetId && (
        <>
          <Text strong style={{ display: 'block', fontSize: 14, marginBottom: '1rem' }}>
            Dataset: Default
          </Text>

          <Descriptions
            size="small"
            column={2}
            variant="bordered"
            labelStyle={{ color: '#666', fontWeight: 500, width: 140 }}
            style={{ marginBottom: '1.6rem' }}
          >
            <Descriptions.Item label="名称">
              <Text type="secondary">未命名</Text>
            </Descriptions.Item>
            <Descriptions.Item label="清理条目">
              {datasetTotal.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="条目数">
              {datasetTotal.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="读取次数">
              {dsReads.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="写入次数">
              {datasetTotal.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="存储大小">
              {formatBytes(dsStorageBytes)}
            </Descriptions.Item>
            <Descriptions.Item label="数据集 ID" span={2}>
              <Tooltip title="点击复制">
                <Text
                  code
                  style={{ fontSize: 12, cursor: 'pointer' }}
                  onClick={() => copyToClipboard(datasetId)}
                >
                  {datasetId}
                </Text>
              </Tooltip>
            </Descriptions.Item>
          </Descriptions>

          {/* 导出区域 */}
          <Card size="small" title="导出数据集" styles={{ body: { padding: '1.2rem 1.6rem' } }}>
            {/* 视图切换 */}
            <Flex align="center" gap={8} style={{ marginBottom: '1rem' }}>
              <Text type="secondary" style={{ fontSize: 12, fontWeight: 500 }}>视图</Text>
              <Segmented
                size="small"
                value={exportView}
                onChange={setExportView}
                options={[
                  { value: 'overview', label: 'Overview' },
                  { value: 'all', label: 'All fields' },
                ]}
              />
            </Flex>

            {/* 格式选择 */}
            <Flex align="center" gap={8} wrap style={{ marginBottom: '1rem' }}>
              <Text type="secondary" style={{ fontSize: 12, fontWeight: 500 }}>格式</Text>
              <Space wrap size={4}>
                {EXPORT_FORMATS.map(f => (
                  <Button
                    key={f}
                    size="small"
                    type={format === f.toLowerCase() ? 'primary' : 'default'}
                    onClick={() => setFormat(f.toLowerCase())}
                    style={{ fontSize: 12 }}
                  >
                    {f}
                  </Button>
                ))}
              </Space>
            </Flex>

            {/* 操作区 */}
            <Flex align="center" gap={12} wrap>
              <Button
                type="primary"
                size="small"
                icon={<DownloadOutlined />}
                onClick={() => window.open(buildExportUrl(format, exportView), '_blank')}
              >
                Download
              </Button>
              <Button
                type="link"
                size="small"
                href={buildExportUrl('html', exportView)}
                target="_blank"
                style={{ padding: 0 }}
              >
                新标签页查看
              </Button>
              <Button
                type="link"
                size="small"
                href={buildExportUrl('html', exportView)}
                target="_blank"
                style={{ padding: 0 }}
              >
                预览
              </Button>
              <Button
                type="link"
                size="small"
                icon={<LinkOutlined />}
                onClick={() => copyToClipboard(`${origin}/api/datasets/${datasetId}/items`)}
                style={{ padding: 0 }}
              >
                Copy shareable link
              </Button>
            </Flex>
          </Card>
        </>
      )}

      {/* ===== 键值存储面板 ===== */}
      {activeSubTab === 'kv' && (
        <>
          <Text strong style={{ display: 'block', fontSize: 14, marginBottom: '1rem' }}>
            键值存储
          </Text>
          <Descriptions
            size="small"
            column={2}
            variant="bordered"
            labelStyle={{ color: '#666', fontWeight: 500, width: 140 }}
          >
            <Descriptions.Item label="键数量">{kvKeyCount}</Descriptions.Item>
            {kvKeys.slice(0, 10).map(k => (
              <Descriptions.Item key={k.key} label={k.key}>
                {k.contentType}
              </Descriptions.Item>
            ))}
            {kvKeys.length > 10 && (
              <Descriptions.Item label="…">还有 {kvKeys.length - 10} 个键</Descriptions.Item>
            )}
            {run?.kvStoreId && (
              <Descriptions.Item label="存储 ID">
                <Text code style={{ fontSize: 12 }}>{run.kvStoreId}</Text>
              </Descriptions.Item>
            )}
          </Descriptions>
        </>
      )}

      {/* ===== 请求队列面板 ===== */}
      {activeSubTab === 'queue' && (
        <>
          <Text strong style={{ display: 'block', fontSize: 14, marginBottom: '1rem' }}>
            请求队列
          </Text>
          <Descriptions
            size="small"
            column={2}
            variant="bordered"
            labelStyle={{ color: '#666', fontWeight: 500, width: 140 }}
          >
            <Descriptions.Item label="总计">{rqTotal.toLocaleString()}</Descriptions.Item>
            <Descriptions.Item label="等待中">{rqPending.toLocaleString()}</Descriptions.Item>
            <Descriptions.Item label="已处理">{rqHandled.toLocaleString()}</Descriptions.Item>
            <Descriptions.Item label="失败">{rqFailed.toLocaleString()}</Descriptions.Item>
            {run?.requestQueueId && (
              <Descriptions.Item label="队列 ID">
                <Text code style={{ fontSize: 12 }}>{run.requestQueueId}</Text>
              </Descriptions.Item>
            )}
          </Descriptions>
        </>
      )}
    </div>
  );
}
