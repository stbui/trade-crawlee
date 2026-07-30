/**
 * DatasetsTab — 数据集 Tab（容器组件）
 *
 * 职责：
 *   1. 调用 useDatasetList() API hook 获取数据
 *   2. 使用 useListState 管理过滤/分页/选择状态
 *   3. 定义数据集特有的列配置、行渲染、删除/导出操作
 *   4. 渲染 ListView（纯展示组件）
 */
import { useList } from '@refinedev/core';
import { App } from 'antd';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import PageLoader from '@/components/page-loader';
import type { Dataset } from '@/types';

import { ActionMenu } from '../components/ActionMenu';
import { ListView, fmtDate, fmtBytes } from '../components/ListView';
import type { Column } from '../components/ListView';
import { useListState } from '../components/use-list-state';

/* ================================================================
   列配置
   ================================================================ */

const COLUMNS: Column[] = [
  { key: 'itemCount', label: '条目数', align: 'right', bold: true },
  { key: 'storageBytes', label: '大小', align: 'right' },
  { key: 'createdAt', label: '创建时间' },
  { key: 'updatedAt', label: '修改时间' },
];

/* ================================================================
   组件
   ================================================================ */

export default function DatasetsTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: __q, result: __r } = useList<Dataset>({ resource: 'datasets', pagination: { mode: 'off' } });
  const { isLoading, refetch } = __q ?? {};
  const data = (__r?.data ?? []) as Dataset[];
  const loading = isLoading;
  const refresh = refetch;

  /* ── 列表状态（过滤/分页/选择） ── */

  const { paged, filtered, setSelected, clearSelection, ...listViewProps } = useListState<Dataset>({
    data: data || [],
    getId: d => d.id,
    getName: d => d.name,
    filterFn: (d, search, showUnnamed) => {
      if (!showUnnamed && !d.name) return false;
      if (search) {
        const q = search.toLowerCase();
        return d.id.toLowerCase().includes(q) || (d.name || '').toLowerCase().includes(q);
      }
      return true;
    },
  });

  /* ── 删除单个数据集 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除数据集',
      content: `确定删除「${name || id}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          const r = await fetch(`/api/datasets/${id}`, { method: 'DELETE' });
          const j = await r.json();
          if (j.error_code === 0) {
            message.success('已删除');
            refresh();
          } else {
            message.error(j.msg || '删除失败');
          }
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [message, modal, refresh]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(async () => {
    const ids = Array.from(listViewProps.selected);
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${ids.length} 个数据集吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of ids) {
          try {
            const r = await fetch(`/api/datasets/${id}`, { method: 'DELETE' });
            const j = await r.json();
            if (j.error_code === 0) success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个数据集`);
        clearSelection();
        refresh();
      },
    });
  }, [listViewProps.selected, clearSelection, modal, message, refresh]);

  /* ── 导出 ── */

  const handleExport = useCallback((id: string, fmt: string) => {
    window.open(`/api/datasets/${id}/export?format=${fmt}`, '_blank');
  }, []);

  /* ── 行渲染回调 ── */

  const renderId = useCallback(
    (item: unknown) => {
      const d = item as Dataset;
      return (
        <a
          style={{ color: '#246dff', textDecoration: 'none', fontFamily: 'monospace', fontSize: '1.2rem', cursor: 'pointer' }}
          onClick={e => { e.stopPropagation(); navigate(`/apify/storage/datasets/${d.id}`); }}
        >{d.id}</a>
      );
    },
    [navigate],
  );

  const renderName = useCallback(
    (item: unknown) => {
      const d = item as Dataset;
      return d.name || <span style={{ color: '#919191' }}>未命名</span>;
    },
    [],
  );

  const renderCell = useCallback(
    (item: unknown, col: Column) => {
      const d = item as Dataset & { storageBytes?: number };
      switch (col.key) {
        case 'itemCount':
          return (d.itemCount || 0).toLocaleString();
        case 'storageBytes':
          return fmtBytes(d.storageBytes || 0);
        case 'createdAt':
          return fmtDate(d.createdAt);
        case 'updatedAt':
          return fmtDate(d.updatedAt);
        default:
          return '—';
      }
    },
    [],
  );

  const renderActions = useCallback(
    (item: unknown) => {
      const d = item as Dataset;
      return (
        <ActionMenu
          onViewDetail={() => navigate(`/apify/storage/datasets/${d.id}`)}
          onExport={fmt => handleExport(d.id, fmt)}
          onDelete={() => handleDelete(d.id, d.name)}
        />
      );
    },
    [navigate, handleExport, handleDelete],
  );

  return (
    <ListView
      loading={loading}
      loader={<PageLoader />}
      description={
        <>
          数据集用于存储结构化数据，可导出为 JSON、JSONL、CSV、Excel 或 HTML 等格式。{' '}
          <a href="https://docs.apify.com/platform/storage/dataset" target="_blank" style={{ color: '#246dff' }} rel="noreferrer">了解更多</a>
        </>
      }
      warning={
        <>
          未命名的数据集将在 7 天后自动删除。{' '}
          <a href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a>
        </>
      }
      countLabel="数据集"
      emptyText="暂无数据集"
      columns={COLUMNS}
      renderId={renderId}
      renderName={renderName}
      renderCell={renderCell}
      renderActions={renderActions}
      items={paged}
      total={filtered.length}
      getId={d => (d as Dataset).id}
      getName={d => (d as Dataset).name}
      {...listViewProps}
      bulkActions={[
        { label: '删除', onClick: handleBatchDelete, danger: true },
      ]}
    />
  );
}
