'use client';

/**
 * 附件库 — GET /v2/crawlers/:id/attachments
 *
 * 解析阶段识别附件链接（attachmentRules 正则）→ 下载 worker 落盘；
 * 状态：pending 待下载 / downloading 下载中 / done 已归档 / failed 失败（可重试）。
 */

import {
  App, Button, Empty, Input, Select, Space, Spin, Table, Tag, Tooltip, Typography,
} from 'antd';
import { CloudDownloadOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { apiFetch, getToken } from '@/lib/api-client';
import { api } from '@/utils/resource';
import { fmtBytes, fmtDateTime } from '@/utils/format';

const { Text, Title } = Typography;

interface AttachmentItem {
  id: string;
  url: string;
  name: string;
  sourceUrl: string;
  size: number;
  mimeType: string;
  status: 'pending' | 'downloading' | 'done' | 'failed';
  error: string;
  downloadedAt: string;
  createdAt: string;
}

const STATUS_COLOR: Record<string, string> = {
  pending: 'default',
  downloading: 'processing',
  done: 'success',
  failed: 'error',
};

const STATUS_LABEL: Record<string, string> = {
  pending: '待下载',
  downloading: '下载中',
  done: '已归档',
  failed: '失败',
};

const PAGE_SIZE = 20;

export default function CrawlerAttachmentsPage() {
  const { crawlerId = '' } = useParams();
  const { message } = App.useApp();
  const [items, setItems] = useState<AttachmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [status, setStatus] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (search) params.set('search', search);
      params.set('offset', String((page - 1) * PAGE_SIZE));
      params.set('limit', String(PAGE_SIZE));
      const data = await apiFetch<{ items: AttachmentItem[]; total: number }>(
        `${api.crawlerAttachments(crawlerId)}?${params.toString()}`,
      );
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch { /* apiFetch 已统一提示 */ } finally {
      setLoading(false);
    }
  }, [crawlerId, status, search, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDownloadAll = useCallback(async () => {
    setDownloading(true);
    try {
      const stats = await apiFetch<{ downloaded: number; failed: number; skipped: number }>(
        api.crawlerAttachmentsDownload(crawlerId),
        { method: 'POST' },
      );
      message.success(`下载完成：成功 ${stats.downloaded} / 失败 ${stats.failed} / 跳过 ${stats.skipped}`);
      void load();
    } catch { /* apiFetch 已统一提示 */ } finally {
      setDownloading(false);
    }
  }, [crawlerId, load, message]);

  const downloadFile = useCallback((item: AttachmentItem) => {
    const token = getToken();
    const url = `${api.crawlerAttachmentFile(crawlerId, item.id)}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    window.open(url, '_blank');
  }, [crawlerId]);

  return (
    <div className="p-7">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <Title level={4} className="m-0 font-[650]">附件库</Title>
          <Text type="secondary">解析时按附件规则自动识别（PDF/表格/压缩包），下载落盘归档</Text>
        </div>
        <Space>
          <Select
            allowClear
            placeholder="状态"
            style={{ width: 120 }}
            value={status}
            onChange={(v) => { setStatus(v); setPage(1); }}
            options={Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))}
          />
          <Input.Search
            allowClear
            placeholder="搜索文件名 / URL"
            style={{ width: 220 }}
            onSearch={(v) => { setSearch(v.trim()); setPage(1); }}
          />
          <Button icon={<CloudDownloadOutlined />} loading={downloading} onClick={handleDownloadAll}>
            立即下载
          </Button>
        </Space>
      </div>

      <Spin spinning={loading}>
        <Table<AttachmentItem>
          rowKey="id"
          dataSource={items}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total,
            showSizeChanger: false,
            showTotal: (t) => `共 ${t} 个附件`,
            onChange: (p) => setPage(p),
          }}
          locale={{ emptyText: <Empty description="暂无附件（解析含附件的页面后自动生成）" /> }}
          columns={[
            {
              title: '文件名',
              dataIndex: 'name',
              render: (name: string, r) => (
                r.status === 'done'
                  ? <a onClick={() => downloadFile(r)}><DownloadOutlined className="mr-1" />{name}</a>
                  : <span>{name}</span>
              ),
            },
            {
              title: '来源页',
              dataIndex: 'sourceUrl',
              ellipsis: true,
              render: (u: string) => <a href={u} target="_blank" rel="noreferrer" className="text-xs">{u}</a>,
            },
            {
              title: '大小',
              dataIndex: 'size',
              width: 100,
              render: (s: number) => fmtBytes(s),
            },
            {
              title: '类型',
              dataIndex: 'mimeType',
              width: 140,
              ellipsis: true,
              render: (m: string) => <Text type="secondary" style={{ fontSize: 12 }}>{m || '-'}</Text>,
            },
            {
              title: '状态',
              dataIndex: 'status',
              width: 100,
              render: (s: string, r) => (
                <Tooltip title={s === 'failed' ? r.error : undefined}>
                  <Tag color={STATUS_COLOR[s] ?? 'default'}>{STATUS_LABEL[s] ?? s}</Tag>
                </Tooltip>
              ),
            },
            {
              title: '下载时间',
              dataIndex: 'downloadedAt',
              width: 160,
              render: (t: string) => (t ? fmtDateTime(t) : '-'),
            },
            {
              title: '操作',
              width: 90,
              render: (_, r) =>
                r.status === 'failed'
                  ? <Button type="link" size="small" icon={<ReloadOutlined />} onClick={handleDownloadAll}>重试</Button>
                  : null,
            },
          ]}
        />
      </Spin>
    </div>
  );
}
