import { getToken } from '../../lib/api-client';
'use client';

/**
 * Run Detail — Storage 子页（antd v6 重构）
 *
 * Subtabs: 数据集 / 键值存储 / 请求队列
 * 数据集内含：属性信息 + 导出区域
 */

import { DownloadOutlined, LinkOutlined } from '@ant-design/icons';
import { App, Button, Card, Descriptions, Flex, Segmented, Space, Tooltip, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router';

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

/** 复制到剪贴板并弹出提示 */
function useCopyToClipboard() {
  const { message } = App.useApp();
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success('已复制到剪贴板');
    } catch {
      message.error('复制失败');
    }
  };
}

/** 导出格式（key 与后端 export.utils 支持的格式一致） */
const EXPORT_FORMATS = [
  { key: 'csv', label: 'CSV' },
  { key: 'json', label: 'JSON' },
  { key: 'jsonl', label: 'JSONL' },
  { key: 'html', label: 'HTML' },
  { key: 'xml', label: 'XML' },
  { key: 'xlsx', label: 'XLSX' },
] as const;

/* ================================================================
   组件
   ================================================================ */

/** 存储 ID：点击复制 + 跳转存储详情页 */
function StorageId({ value, linkLabel, linkPath }: { value: string; linkLabel: string; linkPath: string }) {
  const navigate = useNavigate();
  const copyToClipboard = useCopyToClipboard();

  return (
    <Flex align="center" gap={12}>
      <Tooltip title="点击复制">
        <Text
          code
          className="text-xs cursor-pointer"
          onClick={() => copyToClipboard(value)}
        >
          {value}
        </Text>
      </Tooltip>
      <Typography.Link className="text-xs" onClick={() => navigate(linkPath)}>
        {linkLabel}
      </Typography.Link>
    </Flex>
  );
}

interface StorageTabProps {
  datasetId: string
  datasetTotal: number
  run: Run | null
}

export function Storage({ datasetId, datasetTotal, run }: StorageTabProps) {
  const [exportView, setExportView] = useState('overview');
  const [format, setFormat] = useState('json');
  const copyToClipboard = useCopyToClipboard();

  const storage: NonNullable<Run['storage']> =
    run?.storage ?? ({} as NonNullable<Run['storage']>);
  const dsStorageBytes = storage.datasetStorageBytes ?? 0;
  const dsReads = storage.datasetReads ?? 0;
  const dsWrites = storage.datasetWrites ?? 0;
  const kvKeyCount = (storage.kvStoreKeyCount as number) ?? 0;
  const kvKeys = (storage.kvStoreKeys as Array<{ key: string; contentType: string }>) || [];
  const rqPending = (storage.requestQueuePending as number) ?? 0;
  const rqHandled = (storage.requestQueueHandled as number) ?? 0;
  const rqFailed = (storage.requestQueueFailed as number) ?? 0;
  const rqTotal = (storage.requestQueueTotal as number) ?? (rqPending + rqHandled + rqFailed);

  const buildExportUrl = (fmt: string, view?: string) => {
    const params = new URLSearchParams({ format: fmt });
    if (view) params.set('view', view);
    return `/v2/datasets/${datasetId}/items/download?${params.toString()}&token=${getToken()}`;
  };
  const htmlExportUrl = buildExportUrl('html', exportView);

  return (
    <div>
      <Text type="secondary" className="block mb-5 leading-6">
        执行器使用存储来保存数据。可从此处下载数据或通过 API 访问。{' '}
        <Typography.Link href="https://docs.apify.com/platform/storage" target="_blank">了解更多</Typography.Link>
      </Text>

      {/* ===== 数据集 ===== */}
      {datasetId && (
        <>
          <Text strong className="block text-base mb-6">
            数据集
          </Text>

          <Descriptions size="small" column={2} bordered className="mb-6">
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
              {dsWrites.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="存储大小">
              {formatBytes(dsStorageBytes)}
            </Descriptions.Item>
            <Descriptions.Item label="数据集 ID" span={2}>
              <StorageId
                value={datasetId}
                linkLabel="查看数据集"
                linkPath={`/apify/storage/datasets/${datasetId}`}
              />
            </Descriptions.Item>
          </Descriptions>

          {/* 导出区域 */}
          <Card size="small" title="导出数据集" className="mb-8">
            <Flex vertical gap={12}>
              <Flex align="center" gap={8}>
                <Text type="secondary" className="font-medium w-16">视图</Text>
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

              <Flex align="center" gap={8}>
                <Text type="secondary" className="font-medium w-16">格式</Text>
                <Space wrap size={4}>
                  {EXPORT_FORMATS.map(f => (
                    <Button
                      key={f.key}
                      size="small"
                      type={format === f.key ? 'primary' : 'default'}
                      onClick={() => setFormat(f.key)}
                    >
                      {f.label}
                    </Button>
                  ))}
                </Space>
              </Flex>

              <Flex align="center" gap={12}>
                <Button
                  type="primary"
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => window.open(buildExportUrl(format, exportView), '_blank')}
                >
                  下载
                </Button>
                <Button type="link" size="small" href={htmlExportUrl} target="_blank">
                  新标签页查看
                </Button>
                <Button
                  type="link"
                  size="small"
                  icon={<LinkOutlined />}
                  onClick={() => copyToClipboard(`${window.location.origin}/v2/datasets/${datasetId}/items`)}
                >
                  复制 API 链接
                </Button>
              </Flex>
            </Flex>
          </Card>
        </>
      )}

      {/* ===== 键值存储 ===== */}
      <Text strong className="block my-4">
        键值存储
      </Text>
      <Descriptions size="small" column={2} bordered className="mb-8">
        <Descriptions.Item label="键数量">{kvKeyCount}</Descriptions.Item>
        {kvKeys.slice(0, 10).map(k => (
          <Descriptions.Item key={k.key} label={k.key}>
            {k.contentType}
          </Descriptions.Item>
        ))}
        {kvKeys.length > 10 && (
          <Descriptions.Item label="…">还有 {kvKeys.length - 10} 个键</Descriptions.Item>
        )}
        {run?.defaultKeyValueStoreId && (
          <Descriptions.Item label="存储 ID">
            <StorageId
              value={run.defaultKeyValueStoreId}
              linkLabel="查看存储"
              linkPath={`/apify/storage/kv-stores/${run.defaultKeyValueStoreId}`}
            />
          </Descriptions.Item>
        )}
      </Descriptions>

      {/* ===== 请求队列 ===== */}
      <Text strong className="block my-4">
        请求队列
      </Text>
      <Descriptions size="small" column={2} bordered>
        <Descriptions.Item label="总计">{rqTotal.toLocaleString()}</Descriptions.Item>
        <Descriptions.Item label="等待中">{rqPending.toLocaleString()}</Descriptions.Item>
        <Descriptions.Item label="已处理">{rqHandled.toLocaleString()}</Descriptions.Item>
        <Descriptions.Item label="失败">{rqFailed.toLocaleString()}</Descriptions.Item>
        {run?.defaultRequestQueueId && (
          <Descriptions.Item label="队列 ID">
            <StorageId
              value={run.defaultRequestQueueId}
              linkLabel="查看队列"
              linkPath={`/apify/storage/queues/${run.defaultRequestQueueId}`}
            />
          </Descriptions.Item>
        )}
      </Descriptions>
    </div>
  );
}
