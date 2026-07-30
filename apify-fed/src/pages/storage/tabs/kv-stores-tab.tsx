/**
 * KvStoresTab — KV Store Tab（容器组件）
 *
 * 职责：
 *   1. 调用 useKvStoreList() API hook 获取数据
 *   2. 使用 useListState 管理过滤/分页/选择状态
 *   3. 定义 KV Store 特有的列配置、行渲染、删除操作
 *   4. 渲染 ListView
 */
import { useList } from '@refinedev/core';
import { App } from 'antd';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import { RowActions } from '@/components';
import PageLoader from '@/components/page-loader';


import { ListView, fmtDate, fmtBytes } from '../components/ListView';
import type { Column } from '../components/ListView';
import { useListState } from '../components/use-list-state';

/* ================================================================
   类型定义
   ================================================================ */

/** API 返回的 KV Store 列表项（比 KvStoreGroup 多了 storageBytes/createdAt/updatedAt） */
interface KvStoreItem {
  storeId: string
  storeName: string
  storageBytes?: number
  createdAt?: string
  updatedAt?: string
  keys?: string[]
}

/* ================================================================
   列配置
   ================================================================ */

const COLUMNS: Column[] = [
  { key: 'storageBytes', label: '大小', align: 'right' },
  { key: 'createdAt', label: '创建时间' },
  { key: 'updatedAt', label: '修改时间' },
];

/* ================================================================
   组件
   ================================================================ */

export default function KvStoresTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: __q, result: __r } = useList({ resource: 'kv-stores', pagination: { mode: 'off' } });
  const { isLoading, refetch } = __q ?? {};
  const data = (__r?.data ?? []) as KvStoreItem[];
  const loading = isLoading;
  const refresh = refetch;

  /* ── 列表状态（过滤/分页/选择） ── */

  const { paged, filtered, setSelected, clearSelection, ...listViewProps } = useListState<KvStoreItem>({
    // 注：API 返回 KvStoreGroup[]，但实际含有 storageBytes 等字段，强转为 KvStoreItem
    data: (data as unknown as KvStoreItem[]) || [],
    getId: d => d.storeId,
    getName: d => d.storeName,
    filterFn: (d, search, showUnnamed) => {
      if (!showUnnamed && !d.storeName) return false;
      if (search) {
        const q = search.toLowerCase();
        return d.storeId.toLowerCase().includes(q) || (d.storeName || '').toLowerCase().includes(q);
      }
      return true;
    },
  });

  /* ── 删除 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除 KV Store',
      content: `确定删除「${name || id}」吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          const r = await fetch(`/api/kv-stores/${id}`, { method: 'DELETE' });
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
      content: `确定删除选中的 ${ids.length} 个 KV Store 吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of ids) {
          try {
            const r = await fetch(`/api/kv-stores/${id}`, { method: 'DELETE' });
            const j = await r.json();
            if (j.error_code === 0) success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个 KV Store`);
        clearSelection();
        refresh();
      },
    });
  }, [listViewProps.selected, clearSelection, modal, message, refresh]);

  /* ── 行渲染回调 ── */

  const renderId = useCallback(
    (item: unknown) => {
      const d = item as KvStoreItem;
      return (
        <a
          style={{ color: '#246dff', textDecoration: 'none', fontFamily: 'monospace', fontSize: '1.2rem', cursor: 'pointer' }}
          onClick={e => { e.stopPropagation(); navigate(`/apify/storage/kv-stores/${d.storeId}`); }}
        >{d.storeId}</a>
      );
    },
    [navigate],
  );

  const renderName = useCallback(
    (item: unknown) => {
      const d = item as KvStoreItem;
      return d.storeName || <span style={{ color: '#919191' }}>未命名</span>;
    },
    [],
  );

  const renderCell = useCallback(
    (item: unknown, col: Column) => {
      const d = item as KvStoreItem;
      switch (col.key) {
        case 'storageBytes':
          return fmtBytes(d.storageBytes || 0);
        case 'createdAt':
          return fmtDate(d.createdAt || '');
        case 'updatedAt':
          return fmtDate(d.updatedAt || '');
        default:
          return '—';
      }
    },
    [],
  );

  const renderActions = useCallback(
    (item: unknown) => {
      const d = item as KvStoreItem;
      return (
        <RowActions items={[
          { key: 'view', label: '查看详情', onClick: () => navigate(`/apify/storage/kv-stores/${d.storeId}`) },
          { key: 'delete', label: '删除', danger: true, onClick: () => handleDelete(d.storeId, d.storeName) },
        ]} />
      );
    },
    [navigate, handleDelete],
  );

  return (
    <ListView
      loading={loading}
      loader={<PageLoader />}
      description={
        <>
          键值存储将记录或文件保存在唯一键下，用于存储输入/输出、持久化爬取状态、保存截图等。
          <a href="https://docs.apify.com/platform/storage/key-value-store" target="_blank" style={{ color: '#246dff' }} rel="noreferrer">了解更多</a>
        </>
      }
      warning={
        <>
          未命名的键值存储将在 7 天后自动删除。
          <a href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a>
        </>
      }
      countLabel="键值存储"
      emptyText="暂无键值存储"
      columns={COLUMNS}
      renderId={renderId}
      renderName={renderName}
      renderCell={renderCell}
      renderActions={renderActions}
      items={paged}
      total={filtered.length}
      getId={d => (d as KvStoreItem).storeId}
      getName={d => (d as KvStoreItem).storeName}
      {...listViewProps}
      bulkActions={[
        { label: '删除', onClick: handleBatchDelete, danger: true },
      ]}
    />
  );
}
