'use client';

import { ArrowLeftOutlined, LeftOutlined, DownOutlined } from '@ant-design/icons';
import {
  App, Button, Space, Flex, Typography, Segmented, Descriptions,
  Table, Empty, Dropdown, Card, Tooltip, Result,
} from 'antd';
import type { MenuProps } from 'antd';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import { useInvalidate } from '@refinedev/core';
import PageLoader from '@/components/page-loader';
import type { Dataset, DatasetItem } from '@/types';

import { EXPORT_FORMATS } from './constants';

const { Text } = Typography;
const PAGE_SIZE = 20;

/* ================================================================
   工具函数
   ================================================================ */

function renderCellValue(v: unknown) {
  if (v === null || v === undefined)
    return <Text type="secondary" style={{ color: '#eaeaea' }}>—</Text>;
  const str = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return <Tooltip title={str}><span>{str.slice(0, 150)}</span></Tooltip>;
}

function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

function fmtBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ================================================================
   页面组件
   ================================================================ */

export default function DatasetDetailPage() {
  const { storageId: id } = useParams<{ storageId: string }>();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const invalidate = useInvalidate();

  const [meta, setMeta] = useState<Dataset | null>(null);
  const [items, setItems] = useState<DatasetItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [view, setView] = useState<'overview' | 'all'>('overview');
  const [format, setFormat] = useState<'table' | 'json'>('table');
  const [showDetails, setShowDetails] = useState(false);

  /* ---- 加载数据 ---- */
  const loadData = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    Promise.all([
      fetch(`/api/datasets/${id}`).then(r => r.json()),
      fetch(`/api/datasets/${id}/items?offset=0&limit=500`).then(r => r.json()),
    ]).then(([metaRes, itemsRes]) => {
      if (metaRes.error_code === 0) setMeta(metaRes.data);
      else setError(metaRes.msg || '加载数据集失败');
      if (itemsRes.error_code === 0) {
        setItems(itemsRes.data?.items || []);
        setTotal(itemsRes.data?.total || 0);
      }
      setLoading(false);
    }).catch((e) => {
      setError(e.message || '网络请求失败，请稍后重试');
      setLoading(false);
    });
  }, [id]);

  useEffect(() => { loadData(); }, [loadData]);

  /* ---- 关联 Actor Schema ---- */
  const [actorSchema, setActorSchema] = useState<Record<string, unknown> | undefined>(undefined);
  useEffect(() => {
    if (!meta?.actorId) return;
    fetch(`/api/actors/${meta.actorId}`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0 && j.data?.datasetSchema) {
          setActorSchema(j.data.datasetSchema);
        }
      })
      .catch(() => { });
  }, [meta?.actorId]);

  /* ---- 字段派生 ---- */
  const fieldLabels = useMemo(() => {
    if (!actorSchema) return {} as Record<string, string>;
    const fields = (actorSchema.fields as Array<{ name: string; description: string }>) || [];
    const map: Record<string, string> = {};
    for (const f of fields) {
      if (f.name) map[f.name] = f.description || f.name;
    }
    return map;
  }, [actorSchema]);

  const allFields = useMemo(() => {
    if (items.length === 0) return [];
    const set = new Set<string>();
    items.forEach(it => { if (it.data) Object.keys(it.data).forEach(k => set.add(k)); });
    return Array.from(set);
  }, [items]);

  /**
   * Apify 文档规定：以 # 开头的字段为隐藏字段，
   * 导出时可使用 clean=1 或 skipHidden=1 排除。
   */
  const hiddenFields = useMemo(
    () => allFields.filter(f => f.startsWith('#')),
    [allFields],
  );
  const coreFields = useMemo(
    () => allFields.filter(f => !f.startsWith('#')),
    [allFields],
  );
  const paged = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page, pageSize]);
  const allData = useMemo(
    () => items.map(item => ({ _key: item.id, ...item.data })),
    [items],
  );

  const [showHidden, setShowHidden] = useState(false);
  const visibleFields = view === 'all' ? (showHidden ? allFields : coreFields) : coreFields;

  /* ---- Table 列与数据 ---- */
  const columns = useMemo(() => [
    {
      title: '#',
      key: '_rowNum',
      width: 48,
      render: (_: unknown, __: unknown, idx: number) => (
        <RowNumText>{(page - 1) * PAGE_SIZE + idx + 1}</RowNumText>
      ),
    },
    ...visibleFields.map(f => ({
      title: (
        <>
          <ColHeaderText>
            {fieldLabels[f] || f.split('.').pop() || f}
          </ColHeaderText>
          <br />
          <ColSubText>
            {f}
          </ColSubText>
        </>
      ),
      dataIndex: f,
      key: f,
      ellipsis: { showTitle: false },
      width: 250,
      render: (val: unknown) => renderCellValue(val),
    })),
  ], [visibleFields, fieldLabels, page]);

  const dataSource = useMemo(
    () => allData,
    [allData],
  );

  /* ---- 操作回调 ---- */
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleExport = useCallback((fmt: string) => {
    if (!id) return;
    window.open(`/api/datasets/${id}/export?format=${fmt}`, '_blank');
  }, [id]);

  const handleDelete = useCallback(() => {
    if (!id) return;
    modal.confirm({
      title: '删除数据集',
      content: '删除后数据将永久丢失，此操作不可撤销。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        const r = await fetch(`/api/datasets/${id}`, { method: 'DELETE' });
        const j = await r.json();
        if (j.error_code === 0) {
          message.success('已删除');
          invalidate({ resource: 'datasets', invalidates: ['list'] });
          navigate('/apify/storage');
        } else message.error(j.msg || '删除失败');
      },
    });
  }, [id, message, modal, navigate]);

  const handleClean = useCallback(async () => {
    if (!id) return;
    const fields = prompt('输入要保留的字段名（逗号分隔）:', visibleFields.join(','));
    if (!fields) return;
    const r = await fetch(`/api/datasets/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clean', fields: fields.split(',').map(f => f.trim()) }),
    });
    const j = await r.json();
    if (j.error_code === 0) { message.success(`已清理 ${j.data?.cleaned} 条`); window.location.reload(); }
    else message.error(j.msg || '清理失败');
  }, [id, visibleFields, message]);

  /* ---- Dropdown 菜单配置 ---- */
  const actionMenuItems: MenuProps['items'] = useMemo(() => [
    { key: 'csv', label: '导出 CSV', onClick: () => handleExport('csv') },
    { key: 'json', label: '导出 JSON', onClick: () => handleExport('json') },
    { key: 'jsonl', label: '导出 JSONL', onClick: () => handleExport('jsonl') },
    { key: 'xlsx', label: '导出 XLSX', onClick: () => handleExport('xlsx') },
    { type: 'divider' },
    { key: 'clean', label: '清理数据集', onClick: () => handleClean() },
    { type: 'divider' },
    { key: 'delete', label: '删除', danger: true, onClick: () => handleDelete() },
  ], [handleExport, handleClean, handleDelete]);

  const exportMenuItems: MenuProps['items'] = useMemo(() =>
    EXPORT_FORMATS.map(f => ({
      key: f.key,
      label: f.label,
      onClick: () => handleExport(f.key),
    })),
  [handleExport]);

  /* ---- 加载态 / 错误态 / 空态 ---- */
  if (loading) return <PageLoader />;
  if (error) {
    return (
      <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
        <Button icon={<LeftOutlined />} onClick={() => navigate('/apify/storage')} style={{ marginBottom: '1.6rem' }} />
        <Result
          status="error"
          title="加载失败"
          subTitle={error}
          extra={<Button type="primary" onClick={loadData}>重试</Button>}
        />
      </Card>
    );
  }
  if (!meta && items.length === 0) {
    return (
      <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
        <Button icon={<LeftOutlined />} onClick={() => navigate('/apify/storage')} style={{ marginBottom: '1.6rem' }} />
        <Empty description="数据集不存在或已被删除" />
      </Card>
    );
  }

  /* ================================================================
     渲染
     ================================================================ */
  return (
    <Card bordered={false} styles={{ body: { padding: '2.4rem 3.2rem' } }}>
      {/* ===== Header ===== */}
      <Flex justify="space-between" align="flex-start" style={{ marginBottom: '1.6rem' }}>
        <Space align="center" size="middle">

          <Button icon={<ArrowLeftOutlined />} type="text" onClick={() => navigate('/apify/storage')} />
          <Typography.Title level={4} style={{ fontWeight: 650, margin: 0, color: '#171717' }}>{meta?.name || '未命名'}</Typography.Title>
        </Space>

        <Space>
          <Dropdown menu={{ items: actionMenuItems }} trigger={['click']}>
            <Button>操作 <DownOutlined /></Button>
          </Dropdown>
          <Button onClick={() => window.open(`${origin}/api/datasets/${id}`, '_blank')}>
            API
          </Button>
          <Button onClick={() => {
            navigator.clipboard?.writeText(`${origin}/api/datasets/${id}/items`);
            message.success('分享链接已复制');
          }}>
            分享
          </Button>
          <Dropdown menu={{ items: exportMenuItems }} trigger={['click']}>
            <Button type="primary">导出 <DownOutlined /></Button>
          </Dropdown>
        </Space>
      </Flex>

      {/* ===== Subtitle ===== */}
      <Space style={{ marginBottom: '1.6rem', color: '#919191' }}>
        <Typography.Link href={`/api/datasets/${id}`} target="_blank" style={{ fontFamily: 'monospace' }}>#{id}</Typography.Link>
        <Text type="secondary">
          所有者 <Text strong style={{ color: '#171717' }}>{meta?.username || '当前用户'}</Text>
        </Text>
        <DetailButton type="link" size="small" onClick={() => setShowDetails(v => !v)}>
          详情<DownOutlined style={{ transform: showDetails ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', marginLeft: 4, fontSize: 10 }} />
        </DetailButton>
      </Space>

      {/* ===== 详情面板 ===== */}
      {showDetails && (
        <Descriptions
          size="small"
          column={3}
          variant="bordered"
          labelStyle={{ color: '#919191', fontWeight: 500, width: 120 }}
          style={{ marginBottom: '2rem' }}
        >
          <Descriptions.Item label="条目数">{(total || 0).toLocaleString()}</Descriptions.Item>
          <Descriptions.Item label="字段">{allFields.length}</Descriptions.Item>
          <Descriptions.Item label="大小">{fmtBytes((meta as any)?.stats?.storageBytes || 0)}</Descriptions.Item>
          <Descriptions.Item label="创建时间">{fmtTime(meta?.createdAt || '')}</Descriptions.Item>
          <Descriptions.Item label="修改时间">{fmtTime(meta?.updatedAt || '')}</Descriptions.Item>
          <Descriptions.Item label="数据集 ID">
            <Typography.Text code>{id}</Typography.Text>
          </Descriptions.Item>
        </Descriptions>
      )}



      {/* ===== 顶栏：预览链接 + 表格/JSON 切换 ===== */}
      <Flex align="center" style={{ marginBottom: '1.2rem' }}>

        <Segmented
          value={view}
          onChange={(v) => setView(v as 'overview' | 'all')}
          options={[
            { value: 'overview', label: '概览' },
            { value: 'all', label: '全部字段' },
          ]}
        />
        <div style={{ flex: 'auto' }}></div>
        <Button type="link" href={`/api/datasets/${id}/export?format=html`} target="_blank">
          在新标签页中预览
        </Button>

        <Segmented
          value={format}
          onChange={(v) => setFormat(v as 'table' | 'json')}
          options={[
            { value: 'table', label: '表格' },
            { value: 'json', label: 'JSON' },
          ]}
          size="small"
        />
      </Flex>

      {/* ===== 隐藏字段提示 ===== */}
      {view === 'all' && !showHidden && hiddenFields.length > 0 && (
        <Space style={{ marginBottom: '1.2rem' }}>
          <Text type="secondary">隐藏了 {hiddenFields.length} 个字段。</Text>
          <Button type="link" size="small" onClick={() => setShowHidden(true)} style={{ padding: 0 }}>
            显示全部
          </Button>
        </Space>
      )}

      {/* ===== 内容区 ===== */}
      {format === 'json' ? (
        <Card size="small" styles={{ body: { background: '#fafafa' } }}>
          <JsonPre>
            {JSON.stringify(paged.map(it => it.data), null, 2)}
          </JsonPre>
        </Card>
      ) : paged.length === 0 ? (
        <Empty description="暂无数据" />
      ) : (
        <Table
          columns={columns}
          dataSource={dataSource}
          scroll={{ x: 'max-content' }}
          rowKey="_key"
          pagination={{
            current: page,
            pageSize,
            total,
            showQuickJumper: true,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            onChange: (p, ps) => {
              setPage(p);
              if (ps !== pageSize) setPageSize(ps);
            },
          }}
          size="small"
        />
      )}
    </Card>
  );
}

// ── Styled components ──
const RowNumText = styled.span`color:#919191;`;
const ColHeaderText = styled.span`font-size:1.4rem;font-weight:600;color:rgb(31,33,35);`;
const ColSubText = styled.span`font-size:1.1rem;line-height:1;color:#999;`;
const DetailButton = styled(Button)`&& { padding: 0; height: auto; }`;
const JsonPre = styled.pre`overflow:auto;margin:0;`;
