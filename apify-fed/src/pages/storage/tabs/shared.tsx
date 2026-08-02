/**
 * 存储模块列表 Tab 共享工具
 *
 * 三个列表 Tab（数据集 / KV Store / 请求队列）的公共逻辑：
 * 字节格式化、统一分页配置、描述区、搜索过滤。
 */
import type { ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';
import { Typography } from 'antd';
import type { TablePaginationConfig } from 'antd';

const { Text } = Typography;

/* ================================================================
   字节格式化
   ================================================================ */

export function fmtBytes(bytes?: number): string {
  if (!bytes || bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ================================================================
   统一分页配置
   ================================================================ */

export const PAGINATION: TablePaginationConfig = {
  showQuickJumper: true,
  showSizeChanger: true,
  pageSizeOptions: [10, 20, 50, 100],
  defaultPageSize: 20,
  showTotal: (total: number) => `共 ${total} 条`,
};

/* ================================================================
   描述区 — 说明 + 保留策略
   ================================================================ */

interface StoreDescriptionProps {
  /** 存储类型说明（可含链接） */
  children: ReactNode
  /** 保留策略说明 */
  retention: ReactNode
}

export function StoreDescription({ children, retention }: StoreDescriptionProps) {
  return (
    <div className="mb-5">
      <Text className="block text-sm leading-6 text-body">{children}</Text>
      <Text type="secondary" className="block text-sm leading-6">{retention}</Text>
    </div>
  );
}

/* ================================================================
   搜索过滤 hook — toText 应为模块级稳定函数
   ================================================================ */

export function useStoreFilter<T>(list: T[], toText: (item: T) => string) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!search) return list;
    const q = search.toLowerCase();
    return list.filter(it => toText(it).toLowerCase().includes(q));
  }, [list, search, toText]);

  const clear = useCallback(() => setSearch(''), []);

  return { search, setSearch, filtered, clear };
}
