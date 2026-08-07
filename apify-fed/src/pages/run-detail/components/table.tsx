'use client';

/**
 * DataTable — 通用数据表格
 *
 * 基于 @tanstack/react-table headless 引擎的自绘封装，从 run-detail/output.tsx
 * 的 DatasetTable 抽取泛化：
 * - 粘性表头 + 可选固定右侧列（操作列，横向滚动时不随内容移动）
 * - 行点击 / 行属性 / 单元格类名 按列定制
 * - 加载骨架、空态、分页栏（total > 0 时展示）
 * - 泛型数据行类型，列定义与 antd 渲染完全解耦
 *
 * 用法：
 *   <DataTable<DatasetItem>
 *     data={items}
 *     columns={columns}
 *     loading={loading}
 *     stickyLastColumn
 *     onRowClick={setSelected}
 *     pagination={{ current: page, pageSize, total, onChange }}
 *   />
 */

import { useReactTable, getCoreRowModel, getPaginationRowModel, flexRender, type ColumnDef } from '@tanstack/react-table';
import { Empty, Pagination, Skeleton } from 'antd';
import type { ReactNode, RefObject } from 'react';

import { cn } from '@/components/lib/cn';

/** 分页栏配置（传入且 total > 0 时展示） */
export interface DataTablePagination {
  current: number
  pageSize: number
  total: number
  onChange: (page: number, pageSize: number) => void
  pageSizeOptions?: number[]
  showSizeChanger?: boolean
  showQuickJumper?: boolean
}

interface DataTableProps<T> {
  data: T[]
  columns: ColumnDef<T, unknown>[]
  loading?: boolean
  /** 空态提示（默认「暂无数据」） */
  empty?: ReactNode
  /** 行点击（传入后行可点 + hover 高亮） */
  onRowClick?: (row: T) => void
  /** 行级属性扩展（style/title/className 等） */
  onRow?: (row: T, index: number) => React.HTMLAttributes<HTMLTableRowElement>
  /** 行唯一键（默认按索引） */
  getRowId?: (row: T, index: number) => string
  /** 表头单元格附加类名 */
  headerClassName?: string
  /** 数据单元格附加类名（按列 id 定制，如固定列底色） */
  cellClassName?: (columnId: string, row: T) => string | undefined
  /** 固定最后一列在右侧（操作列），横向滚动时不随内容移动 */
  stickyLastColumn?: boolean
  /** 表格最小宽度（超出时横向滚动） */
  minWidth?: number
  /** 外层容器引用（供父组件测量高度） */
  containerRef?: RefObject<HTMLDivElement | null>
  /** 分页栏 */
  pagination?: DataTablePagination
  /** 加载骨架行数 */
  skeletonRows?: number
  /** 外层容器类名（配合 flex 布局自适应高度） */
  className?: string
}

export default function DataTable<T>({
  data, columns, loading, empty, onRowClick, onRow, getRowId,
  headerClassName, cellClassName, stickyLastColumn, minWidth = 800,
  containerRef, pagination, skeletonRows = 5, className,
}: DataTableProps<T>) {
  // 传入 pagination 时启用分页模型：表格行按当前页截取（否则渲染全部数据行）
  const hasPagination = !!pagination && pagination.total > 0;
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: hasPagination ? getPaginationRowModel() : undefined,
    getRowId,
    state: hasPagination
      ? { pagination: { pageIndex: (pagination.current ?? 1) - 1, pageSize: pagination.pageSize ?? 20 } }
      : undefined,
  });

  const headerGroups = table.getHeaderGroups();
  const rows = table.getRowModel().rows;
  const colSpan = columns.length;
  const showSkeleton = loading && rows.length === 0;

  return (
    <div ref={containerRef} className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-sm" style={{ tableLayout: 'fixed', minWidth }}>
          <thead className="sticky top-0 z-10 bg-bg-muted">
            {headerGroups.map((hg) => (
              <tr key={hg.id} className="border-b border-line">
                {hg.headers.map((header, idx) => {
                  // 最后一列固定右侧，横向滚动时不随内容移动
                  const isStickyLast = stickyLastColumn && idx === hg.headers.length - 1;
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        'th !py-2 font-medium',
                        isStickyLast && 'sticky right-0 z-20 !bg-bg-muted',
                        headerClassName,
                      )}
                      style={{ width: header.getSize() }}
                    >
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {showSkeleton ? (
              Array.from({ length: skeletonRows }).map((_, i) => (
                <tr key={`skeleton-${i}`} className="border-b border-line">
                  <td colSpan={colSpan} className="px-3 py-2">
                    <Skeleton active paragraph={{ rows: 1 }} title={false} />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="py-10 text-center">
                  <Empty description={empty ?? '暂无数据'} />
                </td>
              </tr>
            ) : (
              rows.map((row, rowIndex) => (
                <tr
                  key={row.id}
                  className={cn('border-b border-line', onRowClick && 'cursor-pointer transition-colors hover:bg-bg-muted')}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  {...(onRow ? onRow(row.original, rowIndex) : {})}
                >
                  {row.getVisibleCells().map((cell, idx) => {
                    const isStickyLast = stickyLastColumn && idx === row.getVisibleCells().length - 1;
                    return (
                      <td
                        key={cell.id}
                        className={cn(
                          'td !py-1.5 align-middle',
                          isStickyLast && 'sticky right-0 z-10 !bg-surface',
                          cellClassName?.(cell.column.id, row.original),
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pagination && pagination.total > 0 && (
        <div className="flex justify-end border-t border-line px-3 py-2">
          <Pagination
            current={pagination.current}
            pageSize={pagination.pageSize}
            total={pagination.total}
            onChange={pagination.onChange}
            showSizeChanger={pagination.showSizeChanger ?? true}
            pageSizeOptions={pagination.pageSizeOptions}
            showQuickJumper={pagination.showQuickJumper}
            showTotal={(total) => `共 ${total} 条`}
            size="small"
          />
        </div>
      )}
    </div>
  );
}
