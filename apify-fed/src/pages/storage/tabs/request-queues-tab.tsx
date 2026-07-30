/**
 * RequestQueuesTab — 请求队列 Tab（容器组件）
 *
 * 职责：
 *   1. 调用 useRequestQueueList() API hook 获取数据
 *   2. 使用 useListState 管理过滤/分页/选择状态
 *   3. 定义请求队列特有的列配置、行渲染、删除操作
 *   4. 渲染 ListView
 */
import { useList, useDelete, useDeleteMany } from '@refinedev/core';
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

/** API 返回的请求队列列表项 */
interface QueueItem {
  id: string
  queueName: string
  total: number
  handled: number
  pending: number
  failed: number
  storageBytes?: number
  createdAt?: string
  updatedAt?: string
}

/* ================================================================
   列配置
   ================================================================ */

const COLUMNS: Column[] = [
  { key: 'total', label: '总请求数', align: 'right', bold: true },
  { key: 'handled', label: '已处理请求', align: 'right' },
  { key: 'storageBytes', label: '大小', align: 'right' },
  { key: 'createdAt', label: '创建时间' },
  { key: 'updatedAt', label: '修改时间' },
];

/* ================================================================
   组件
   ================================================================ */

export default function RequestQueuesTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: __q, result: __r } = useList({ resource: 'request-queues', pagination: { mode: 'off' } });
  const { isLoading, refetch } = __q ?? {};
  const data = (__r?.data ?? []) as QueueItem[];
  const loading = isLoading;
  const refresh = refetch;

  /* ── Refine 删除 hooks ── */

  const { mutateAsync: deleteOne } = useDelete();
  const { mutateAsync: deleteMany } = useDeleteMany();

  /* ── 列表状态（过滤/分页/选择） ── */

  const { paged, filtered, setSelected, clearSelection, ...listViewProps } = useListState<QueueItem>({
    data: (data as unknown as QueueItem[]) || [],
    getId: d => d.id,
    getName: d => d.queueName,
    filterFn: (d, search, showUnnamed) => {
      if (!showUnnamed && !d.queueName) return false;
      if (search) {
        const q = search.toLowerCase();
        return d.id.toLowerCase().includes(q) || (d.queueName || '').toLowerCase().includes(q);
      }
      return true;
    },
  });

  /* ── 单个删除 ── */

  const handleDelete = useCallback((id: string, name: string) => {
    modal.confirm({
      title: '删除请求队列',
      content: `确定删除「${name || id}」吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteOne({ resource: 'request-queues', id, successNotification: false });
          message.success('已删除');
          refresh();
        } catch {
          message.error('删除失败');
        }
      },
    });
  }, [message, modal, refresh, deleteOne]);

  /* ── 批量删除 ── */

  const handleBatchDelete = useCallback(async () => {
    const ids = Array.from(listViewProps.selected);
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${ids.length} 个请求队列吗？`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteMany({ resource: 'request-queues', ids, successNotification: false });
          message.success(`已删除 ${ids.length} 个请求队列`);
          clearSelection();
          refresh();
        } catch {
          message.error('批量删除失败');
        }
      },
    });
  }, [listViewProps.selected, clearSelection, modal, message, refresh, deleteMany]);

  /* ── 行渲染回调 ── */

  const renderId = useCallback(
    (item: unknown) => {
      const d = item as QueueItem;
      return (
        <a
          style={{ color: '#246dff', textDecoration: 'none', fontFamily: 'monospace', fontSize: '1.2rem', cursor: 'pointer' }}
          onClick={e => { e.stopPropagation(); navigate(`/apify/storage/queues/${d.id}`); }}
        >{d.id}</a>
      );
    },
    [navigate],
  );

  const renderName = useCallback(
    (item: unknown) => {
      const d = item as QueueItem;
      return d.queueName || <span style={{ color: '#919191' }}>未命名</span>;
    },
    [],
  );

  const renderCell = useCallback(
    (item: unknown, col: Column) => {
      const d = item as QueueItem;
      switch (col.key) {
        case 'total':
          return (d.total || 0).toLocaleString();
        case 'handled':
          return (d.handled || 0).toLocaleString();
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
      const d = item as QueueItem;
      return (
        <RowActions items={[
          { key: 'view', label: '查看详情', onClick: () => navigate(`/apify/storage/queues/${d.id}`) },
          { key: 'delete', label: '删除', danger: true, onClick: () => handleDelete(d.id, d.queueName) },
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
          A request queue is a dynamic list of URLs for deep crawling, starting with a few URLs and recursively following links.{' '}
          <a href="https://docs.apify.com/platform/storage/request-queue" target="_blank" style={{ color: '#246dff' }} rel="noreferrer">了解更多</a>
        </>
      }
      warning={
        <>
          未命名的请求队列将在 7 天后自动删除。队列中的每个请求会在最后一次更新后 7 天过期。{' '}
          <a href="https://docs.apify.com/platform/storage/usage#data-retention" target="_blank" rel="noreferrer">了解更多</a>
        </>
      }
      countLabel="请求队列"
      emptyText="暂无请求队列"
      columns={COLUMNS}
      renderId={renderId}
      renderName={renderName}
      renderCell={renderCell}
      renderActions={renderActions}
      items={paged}
      total={filtered.length}
      getId={d => (d as QueueItem).id}
      getName={d => (d as QueueItem).queueName}
      {...listViewProps}
      bulkActions={[
        { label: '删除', onClick: handleBatchDelete, danger: true },
      ]}
    />
  );
}
