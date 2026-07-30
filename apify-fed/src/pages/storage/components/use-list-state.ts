/**
 * useListState — 通用列表状态 Hook
 *
 * 封装搜索过滤、分页、行选择逻辑，消除三个 Storage Tab 中的重复状态管理。
 * 返回值命名对齐 ListView 组件的 props，可直接通过 {...state} 展开传入。
 */
import { useState, useMemo, useCallback } from 'react';

export interface ListFilter<T> {
  /** 原始数据 */
  data: T[]
  /** 获取行 ID */
  getId: (item: T) => string
  /** 自定义过滤函数：(item, search, showUnnamed) => boolean */
  filterFn: (item: T, search: string, showUnnamed: boolean) => boolean
}

export function useListState<T>({ data, getId, filterFn }: ListFilter<T>) {
  const [showUnnamed, setShowUnnamed] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  /* ── 过滤 ── */

  const handleShowUnnamed = useCallback((v: boolean) => {
    setShowUnnamed(v);
    setPage(1);
    setSelected(new Set());
  }, []);

  const handleSearch = useCallback((v: string) => {
    setSearch(v);
    setPage(1);
    setSelected(new Set());
  }, []);

  /* ── 分页 ── */

  const filtered = useMemo(() => data.filter(item => filterFn(item, search, showUnnamed)), [data, search, showUnnamed, filterFn]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));

  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  /* ── 选择 ── */

  const toggleSelect = useCallback((id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected(prev => {
      const allSelected = paged.every(item => prev.has(getId(item)));
      if (allSelected) {
        const next = new Set(prev);
        paged.forEach(item => next.delete(getId(item)));
        return next;
      }
      const next = new Set(prev);
      paged.forEach(item => next.add(getId(item)));
      return next;
    });
  }, [paged, getId]);

  const clearSelection = useCallback(() => setSelected(new Set()), []);

  return {
    /* ── 直接传入 ListView 的 props（命名对齐） ── */
    showUnnamed,
    onShowUnnamedChange: handleShowUnnamed,
    search,
    onSearchChange: handleSearch,
    page,
    onPageChange: setPage,
    pageSize,
    onPageSizeChange: setPageSize,
    totalPages,
    selected,
    onToggleSelect: toggleSelect,
    onToggleAll: toggleAll,
    onClearSelection: clearSelection,
    /** 当前页数据（需手动传递给 ListView.items） */
    paged,
    /** 过滤后全量数据（总数 = filtered.length 传给 ListView.total） */
    filtered,
    /* ── 内部使用（不传入 ListView） ── */
    setSelected,
    clearSelection,
  } as const;
}
