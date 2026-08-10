'use client';

import { LeftOutlined, DownOutlined } from '@ant-design/icons';
import {
  App, Button, Space, Flex, Typography, Segmented, Descriptions,
  Table, Empty, Dropdown, Tooltip, Result, Form, Select, Modal,
} from 'antd';
import type { MenuProps } from 'antd';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';

import { useInvalidate } from '@refinedev/core';
import { Page, TableSkeleton } from '@/components';
import type { Dataset, DatasetItem } from '@/types';
import { apiFetch, apiFetchList, apiFetchSilent , getToken } from '@/lib/api-client';
import { api } from "@/utils/resource";
import { useDeleteConfirm } from '@/hooks/use-delete-confirm';
import { fmtBytes, fmtDateTime } from '@/utils/format';

import { EXPORT_FORMATS } from './constants';

const { Text } = Typography;
const PAGE_SIZE = 20;

/* ================================================================
   工具函数
   ================================================================ */

function renderCellValue(v: unknown) {
  if (v === null || v === undefined)
    return <Text type="secondary">—</Text>;
  const str = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return <Tooltip title={str}><span>{str.slice(0, 150)}</span></Tooltip>;
}

/* ================================================================
   页面组件
   ================================================================ */

export default function DatasetDetailPage() {
  const { storageId: id } = useParams<{ storageId: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { confirmDelete } = useDeleteConfirm();
  const invalidate = useInvalidate();

  const [meta, setMeta] = useState<Dataset | null>(null);
  /** 列推断样本（前 100 条，不承载分页数据） */
  const [items, setItems] = useState<DatasetItem[]>([]);
  /** 当前页数据（分页请求） */
  const [pagedItems, setPagedItems] = useState<DatasetItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [view, setView] = useState<'overview' | 'all'>('overview');
  const [format, setFormat] = useState<'table' | 'json'>('table');
  const [showDetails, setShowDetails] = useState(false);

  /** 按页拉取条目（避免全量 500 条大 JSON 传输，移动端局域网提速） */
  const fetchPage = useCallback(async (offset: number, limit: number): Promise<{ items: DatasetItem[]; total: number }> => {
    if (!id) return { items: [], total: 0 };
    // items 端点返回裸数组，真实总数在 x-apify-pagination-total 响应头
    return apiFetchList<DatasetItem>(`${api.datasetItems(id)}?offset=${offset}&limit=${limit}`);
  }, [id]);

  /* ---- 加载数据 ---- */
  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      // 元信息 + 前 100 条（仅用于列字段推断）
      const [metaRes, probeRes] = await Promise.all([
        apiFetch<Dataset>(api.dataset(id)),
        fetchPage(0, 100),
      ]);
      setMeta(metaRes);
      setItems(probeRes.items);
      setTotal(probeRes.total);
      // 拉取当前页数据
      const first = await fetchPage(0, PAGE_SIZE);
      setPagedItems(first.items);
      setTotal(first.total);
      setLoading(false);
    } catch (e) {
      setError((e as Error).message || '网络请求失败，请稍后重试');
      setLoading(false);
    }
  }, [id, fetchPage]);

  useEffect(() => { void loadData(); }, [loadData]);

  /** 翻页时拉取对应页 */
  useEffect(() => {
    if (!id || loading) return;
    const offset = (page - 1) * pageSize;
    fetchPage(offset, pageSize).then((d) => {
      setPagedItems(d.items);
      setTotal(d.total);
    }).catch(() => { /* apiFetch 已提示 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize]);

  /* ---- 关联 Actor Schema ---- */
  const [actorSchema, setActorSchema] = useState<Record<string, unknown> | undefined>(undefined);
  useEffect(() => {
    if (!meta?.actorId) return;
    apiFetchSilent<{ datasetSchema?: Record<string, unknown> }>(api.act(meta.actorId))
      .then(j => {
        if (j?.datasetSchema) {
          setActorSchema(j.datasetSchema);
        }
      });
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
    items.forEach(it => {
      // v2 items 为裸对象（条目字段直接在顶层）；兼容旧 { data: 条目 } 嵌套
      const obj = it.data && typeof it.data === 'object' && !Array.isArray(it.data) ? it.data : it;
      Object.keys(obj || {}).forEach(k => set.add(k));
    });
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
  /** 当前页数据（客户端分页） */
  // 分页数据由 fetchPage 提供（分页请求），不再本地切片全量 items
  const paged = pagedItems;

  const [showHidden, setShowHidden] = useState(false);
  const visibleFields = view === 'all' ? (showHidden ? allFields : coreFields) : coreFields;

  /* ---- Table 列与数据 ---- */
  const columns = useMemo(() => [
    {
      title: '#',
      key: '_rowNum',
      width: 48,
      render: (_: unknown, __: unknown, idx: number) => (
        <div>{(page - 1) * pageSize + idx + 1}</div>
      ),
    },
    ...visibleFields.map(f => ({
      title: (
        <div>
          {fieldLabels[f] || f.split('.').pop() || f} <span className="text-xs text-muted">{f}</span>
        </div>
      ),
      dataIndex: f,
      key: f,
      ellipsis: { showTitle: false },
      width: 250,
      render: (val: unknown) => renderCellValue(val),
    })),
  ], [visibleFields, fieldLabels, page, pageSize]);

  /* ---- 操作回调 ---- */
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleExport = useCallback((fmt: string) => {
    if (!id) return;
    window.open(`${api.datasetDownload(id, fmt)}&token=${getToken()}`, '_blank');
  }, [id]);

  const handleDelete = useCallback(() => {
    if (!id) return;
    confirmDelete({
      subject: '数据集',
      name: id,
      content: '删除后数据将永久丢失，此操作不可撤销。',
      apiUrl: api.dataset(id),
      onDone: () => {
        invalidate({ resource: 'datasets', invalidates: ['list'] });
        navigate('/apify/storage');
      },
    });
  }, [id, confirmDelete, navigate, invalidate]);

  /* ---- 清理数据集（Modal 表单） ---- */
  const [cleanOpen, setCleanOpen] = useState(false);
  const [cleanForm] = Form.useForm();
  const [cleaning, setCleaning] = useState(false);

  const handleCleanConfirm = useCallback(async () => {
    if (!id) return;
    try {
      const values = await cleanForm.validateFields();
      setCleaning(true);
      const j = await apiFetch<{ cleaned?: number }>(api.dataset(id), {
        method: 'POST',
        body: JSON.stringify({ action: 'clean', fields: values.fields as string[] }),
      });
      message.success(`已清理 ${j?.cleaned ?? 0} 条记录`);
      setCleanOpen(false);
      cleanForm.resetFields();
      loadData();
      invalidate({ resource: 'datasets', invalidates: ['list'] });
    } catch { /* 表单校验失败或 apiFetch 已提示错误 */ } finally {
      setCleaning(false);
    }
  }, [id, message, cleanForm, loadData, invalidate]);

  /* ---- Dropdown 菜单配置 ---- */
  const actionMenuItems: MenuProps['items'] = useMemo(() => [
    { key: 'csv', label: '导出 CSV', onClick: () => handleExport('csv') },
    { key: 'json', label: '导出 JSON', onClick: () => handleExport('json') },
    { key: 'jsonl', label: '导出 JSONL', onClick: () => handleExport('jsonl') },
    { key: 'xlsx', label: '导出 XLSX', onClick: () => handleExport('xlsx') },
    { type: 'divider' },
    { key: 'clean', label: '清理数据集', onClick: () => setCleanOpen(true) },
    { type: 'divider' },
    { key: 'delete', label: '删除', danger: true, onClick: () => handleDelete() },
  ], [handleExport, handleDelete]);

  const exportMenuItems: MenuProps['items'] = useMemo(() =>
    EXPORT_FORMATS.map(f => ({
      key: f.key,
      label: f.label,
      onClick: () => handleExport(f.key),
    })),
    [handleExport]);

  /* ---- 加载态 / 错误态 / 空态 ---- */
  if (loading) {
    return (
      <Page title={id || '数据集'} backTo="/apify/storage">
        <TableSkeleton rows={6} />
      </Page>
    );
  }
  if (error) {
    return (
      <div className="p-12">
        <Button icon={<LeftOutlined />} onClick={() => navigate('/apify/storage')} className="mb-6" />
        <Result
          status="error"
          title="加载失败"
          subTitle={error}
          extra={<Button type="primary" onClick={loadData}>重试</Button>}
        />
      </div>
    );
  }
  if (!meta && items.length === 0) {
    return (
      <div className="p-12">
        <Button icon={<LeftOutlined />} onClick={() => navigate('/apify/storage')} className="mb-6" />
        <Empty description="数据集不存在或已被删除" />
      </div>
    );
  }

  /* ================================================================
     渲染
     ================================================================ */
  return (
    <Page
      title={meta?.name || id || '未命名'}
      backTo="/apify/storage"
      actions={(
        <Space>
          <Dropdown menu={{ items: actionMenuItems }} trigger={['click']}>
            <Button>操作 <DownOutlined /></Button>
          </Dropdown>
          <Button onClick={() => window.open(`${origin}/v2/datasets/${id}`, '_blank')}>
            API
          </Button>
          <Button onClick={() => {
            navigator.clipboard?.writeText(`${origin}/v2/datasets/${id}/items`);
            message.success('分享链接已复制');
          }}>
            分享
          </Button>
          <Dropdown menu={{ items: exportMenuItems }} trigger={['click']}>
            <Button type="primary">导出 <DownOutlined /></Button>
          </Dropdown>
        </Space>
      )}
    >
      {/* ===== Subtitle ===== */}
      <Space>
        <Typography.Link href={api.dataset(id!)} target="_blank" className="font-mono">#{id}</Typography.Link>
        <Text type="secondary">
          所有者 <Text strong className="text-body">{meta?.username || '当前用户'}</Text>
        </Text>
        <Button type="link" size="small" onClick={() => setShowDetails(v => !v)}>
          详情<DownOutlined style={{ transform: showDetails ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', marginLeft: 4, }} />
        </Button>
      </Space>

      {/* ===== 详情面板 ===== */}
      {showDetails && (
        <Descriptions
          size="small"
          column={3}
          bordered
          labelStyle={{ color: 'var(--color-muted)', fontWeight: 500, width: 120 }}
          className="mb-8"
        >
          <Descriptions.Item label="条目数">{(total || 0).toLocaleString()}</Descriptions.Item>
          <Descriptions.Item label="字段">{allFields.length}</Descriptions.Item>
          <Descriptions.Item label="大小">{fmtBytes(meta?.stats?.storageBytes || 0)}</Descriptions.Item>
          <Descriptions.Item label="创建时间">{fmtDateTime(meta?.createdAt)}</Descriptions.Item>
          <Descriptions.Item label="修改时间">{fmtDateTime(meta?.modifiedAt)}</Descriptions.Item>
          <Descriptions.Item label="数据集 ID">
            <Typography.Text code>{id}</Typography.Text>
          </Descriptions.Item>
        </Descriptions>
      )}

      {/* ===== 顶栏：概览/全部字段 + 表格/JSON 切换 ===== */}
      <Flex align="center" className="mb-5">
        <Segmented
          value={view}
          onChange={(v) => setView(v as 'overview' | 'all')}
          options={[
            { value: 'overview', label: '概览' },
            { value: 'all', label: '全部字段' },
          ]}
        />
        <div className="flex-auto"></div>
        <Button type="link" href={`${api.datasetDownload(id!, 'html')}&token=${getToken()}`} target="_blank">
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
        <Space className="mb-5">
          <Text type="secondary">隐藏了 {hiddenFields.length} 个字段。</Text>
          <Button type="link" size="small" onClick={() => setShowHidden(true)} className="p-0">
            显示全部
          </Button>
        </Space>
      )}

      {/* ===== 内容区 ===== */}
      {format === 'json' ? (
        <div className="max-h-[70vh] overflow-auto rounded-card border border-line bg-bg-muted">
          <pre className="m-0 p-4 font-mono text-sm leading-6">
            {JSON.stringify(paged.map(it => (it.data && typeof it.data === 'object' && !Array.isArray(it.data) ? it.data : it)), null, 2)}
          </pre>
        </div>
      ) : paged.length === 0 ? (
        <Empty description="暂无数据" />
      ) : (
        <Table
          columns={columns}
          dataSource={paged}
          scroll={{ x: 1200 }}
          rowKey={(record: DatasetItem) => record.id || `row-${items.indexOf(record)}`}
          pagination={{
            current: page,
            pageSize,
            total,
            showQuickJumper: true,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p, ps) => {
              setPage(p);
              if (ps !== pageSize) setPageSize(ps);
            },
          }}
          size="small"
        />
      )}

      {/* ===== 清理数据集弹窗 ===== */}
      <Modal title="清理数据集" open={cleanOpen} onOk={handleCleanConfirm} confirmLoading={cleaning}
        onCancel={() => { setCleanOpen(false); cleanForm.resetFields(); }}
        okText="清理" cancelText="取消"
      >
        <Text type="secondary">仅保留所选字段，其余字段将从每条记录中移除。此操作不可撤销。</Text>
        <Form form={cleanForm} layout="vertical" className="mt-4">
          <Form.Item name="fields" label="保留字段" rules={[{ required: true, message: '请选择至少一个字段' }]}>
            <Select
              mode="multiple"
              placeholder="选择要保留的字段"
              options={visibleFields.map(f => ({ value: f, label: f }))}
              maxTagCount="responsive"
            />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  );
}
