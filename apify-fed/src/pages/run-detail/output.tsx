import { getToken } from '../../lib/api-client';
'use client';

import { EyeOutlined } from '@ant-design/icons';
import { Pagination, Skeleton, Segmented, Tag, Typography, Flex, Empty, Tooltip, Button, Drawer, Descriptions, Image, Card, Space } from 'antd';
import { useReactTable, getCoreRowModel, flexRender, type ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { useMemo, useRef, useEffect, useState } from 'react';

import type { DatasetItem, Run } from '@/types';

import { renderCell } from './cell';
import { isImageUrl, isLinkUrl, isTimestamp, isBoolVal, fmtNum } from './utils';

const { Text, Link } = Typography;
/** v2 items 为裸对象（字段在顶层）；兼容旧 { data: 条目 } 嵌套 */
function itemData(it: any): Record<string, unknown> {
  const d = it?.data;
  return d && typeof d === 'object' && !Array.isArray(d) ? d : (it ?? {});
}


interface ViewGroup {
  key: string
  label: string
  emoji: string
  prefix: string
}

interface OutputTabProps {
  run: Run | null
  datasetId: string
  /** 运行引用的数据集已被删除（Storage 页删除后打开运行详情） */
  datasetMissing?: boolean
  datasetItems: DatasetItem[]
  datasetTotal: number
  dsLoading: boolean
  page: number
  pageSize: number
  setPage: (p: number | ((p: number) => number)) => void
  setPageSize: (ps: number) => void
  viewKey: string
  setViewKey: (k: string) => void
  outFormat: 'table' | 'json'
  setOutFormat: (f: 'table' | 'json') => void
  visibleFields: string[]
  allFields: string[]
  viewGroups: ViewGroup[]
  outputSchema?: Record<string, unknown>
}

function fieldLabel(field: string): string {
  const parts = field.split('.');
  const last = parts[parts.length - 1];
  return last
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, s => s.toUpperCase())
    .trim();
}

// 列元数据采样大小 — 覆盖率仅作列标题参考，采样足够
const META_SAMPLE_MAX = 200;

// ─── 条目详情抽屉组件 ───

/** 详情视图值渲染（与表格 renderCell 类型一致，但文本可换行） */
function renderDetailValue(value: unknown) {
  if (value === undefined || value === null) return <Text type="secondary">—</Text>;

  if (isBoolVal(value)) {
    return <Tag color={value ? 'green' : 'red'}>{value ? '是' : '否'}</Tag>;
  }

  if (isImageUrl(value)) {
    return (
      <Image
        src={value as string}
        alt=""
        width={60}
        className="rounded object-cover max-w-full"
      />
    );
  }

  if (isLinkUrl(value)) {
    const s = value as string;
    return (
      <Link href={s} target="_blank" rel="noopener noreferrer"
        className="break-all whitespace-normal"
      >
        {s}
      </Link>
    );
  }

  if (isTimestamp(value)) {
    return (
      <Text className="tabular-nums whitespace-normal">
        {(value as string).replace('T', ' ').replace('Z', ' UTC').slice(0, 19)}
      </Text>
    );
  }

  if (typeof value === 'number') {
    return <Text className="tabular-nums">{fmtNum(value)}</Text>;
  }

  if (typeof value === 'object') {
    return (
      <pre className="m-0 max-h-[240px] overflow-auto whitespace-pre-wrap break-words text-xs leading-6">
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }

  return <Text className="whitespace-normal break-words">{String(value)}</Text>;
}

function ItemDetail({ item }: { item: DatasetItem }) {
  const data = itemData(item);
  const keys = Object.keys(data);

  return (
    <Flex vertical gap="middle">
      <Descriptions title="基本信息" column={1} size="small" bordered styles={{ label: { minWidth: 140 } }}>
        <Descriptions.Item label="条目 ID">
          <Text copyable={{ text: item.id }} className="text-xs">{item.id}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="索引">{item.index}</Descriptions.Item>
        <Descriptions.Item label="创建时间">
          {item.createdAt ? dayjs(item.createdAt).format('YYYY-MM-DD HH:mm:ss') : <Text type="secondary">—</Text>}
        </Descriptions.Item>
        <Descriptions.Item label="所属数据集">

        </Descriptions.Item>
      </Descriptions>

      {keys.length === 0 ? (
        <Empty description="该条目无数据字段" />
      ) : (
        <Descriptions
          title={`数据字段 (${keys.length})`}
          column={1}
          size="small"
          bordered
          styles={{ label: { fontWeight: 500, whiteSpace: 'normal', wordBreak: 'break-word', minWidth: 140 } }}
        >
          {keys.map(key => (
            <Descriptions.Item label={fieldLabel(key)} key={key}>
              {renderDetailValue(data[key])}
            </Descriptions.Item>
          ))}
        </Descriptions>
      )}
    </Flex>
  );
}

export function Output(props: OutputTabProps) {
  const {
    run, datasetId, datasetMissing, datasetItems, datasetTotal, dsLoading,
    page, pageSize, setPage, setPageSize,
    viewKey, setViewKey, outFormat, setOutFormat,
    visibleFields, allFields, viewGroups, outputSchema,
  } = props;

  // 运行输出对象（ActorKit.exit(output) 回传），存在时展示在数据集上方

  // 查看条目详情
  const [selectedItem, setSelectedItem] = useState<DatasetItem | null>(null);

  // 长文本字段黑名单：数据集表格默认不展示正文/摘要类超长字段（所有 actor 通用，避免表格被大段文本撑爆）
  const LONG_TEXT_FIELDS = new Set(['summary', 'content', 'description', 'text', 'body', 'html', 'detail']);

  // 有效列 = 当前视图分组的可见字段，过滤长文本字段
  const effectiveFields = visibleFields.filter(f => !LONG_TEXT_FIELDS.has(f));

  // 动态测量表格可用高度，适配页面剩余空间
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const [scrollY, setScrollY] = useState(400);

  useEffect(() => {
    const el = tableWrapRef.current;
    if (!el || outFormat !== 'table') return;
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        // 表格 body 高度 = 容器高度 - 表头(40px) - 分页(36px) - 边框/间距(8px)
        const h = entry.contentRect.height - 84;
        setScrollY(Math.max(200, Math.round(h)));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [outFormat]);

  const columnLabels = useMemo(() => {
    if (!outputSchema) return {} as Record<string, string>;
    const views = (outputSchema.views as Record<string, unknown>) || {};
    const tableCfg = views.table as Record<string, unknown> || {};
    const columns = tableCfg.columns as Array<{ field: string; header: string }> || [];
    const map: Record<string, string> = {};
    for (const col of columns) {
      if (col.field && col.header) map[col.field] = col.header;
    }
    return map;
  }, [outputSchema]);

  const viewButtons: { key: string; label: string }[] = [
    { key: 'overview', label: '概览' },
    ...viewGroups.map(g => ({ key: g.key, label: g.label })),
    { key: 'all', label: '全部字段' },
  ];

  // 列元数据（coverage / numeric / image）
  // 采样计算：取最多 META_SAMPLE_MAX 条，避免大数据集时 O(N*F) 全量扫描
  const columnMeta = useMemo(() => {
    const meta: Record<string, { coverage: number; numeric: boolean; image: boolean }> = {};
    if (effectiveFields.length === 0 || datasetItems.length === 0) return meta;

    const sample = datasetItems.length > META_SAMPLE_MAX
      ? datasetItems.slice(0, META_SAMPLE_MAX)
      : datasetItems;

    // 单次遍历：同时计算覆盖率 + 数值列/图片列检测
    const counts: Record<string, number> = {};
    const numSamples: Record<string, unknown[]> = {};
    const imgSamples: Record<string, unknown[]> = {};
    effectiveFields.forEach(f => {
      counts[f] = 0;
      numSamples[f] = [];
      imgSamples[f] = [];
    });

    for (const item of sample) {
      const data = itemData(item);
      for (const field of effectiveFields) {
        const v = data[field];
        if (v !== undefined && v !== null && v !== '') counts[field]++;
        if (numSamples[field].length < 5) numSamples[field].push(v);
        if (imgSamples[field].length < 3) imgSamples[field].push(v);
      }
    }

    const sampleLen = sample.length;
    effectiveFields.forEach(field => {
      const nSamples = numSamples[field];
      const iSamples = imgSamples[field];
      meta[field] = {
        coverage: Math.round((counts[field] / sampleLen) * 100),
        numeric: nSamples.length > 0 && nSamples.every(v => v === undefined || v === null || typeof v === 'number'),
        image: iSamples.some(v => isImageUrl(v)),
      };
    });
    return meta;
  }, [effectiveFields, datasetItems]);

  // 稳定的数据列定义 —— 仅字段/元数据变更时重建，翻页不触发
  const stableColumns: ColumnDef<DatasetItem, unknown>[] = useMemo(() => {
    const cols: ColumnDef<DatasetItem, unknown>[] = [];
    effectiveFields.forEach(field => {
      const meta = columnMeta[field] || { coverage: 0, numeric: false, image: false };
      const label = columnLabels[field] || fieldLabel(field);

      cols.push({
        id: field,
        size: meta.image ? 60 : 250,
        header: () => (
          <Flex align="center" gap={4} wrap="nowrap">
            <Text strong>{label}</Text>
            <Tag className="text-xs">{meta.coverage}%</Tag>
          </Flex>
        ),
        cell: (ctx) => renderCell(itemData(ctx.row.original)[field]),
      });
    });
    return cols;
  }, [effectiveFields, columnMeta, columnLabels]);

  // 行号列与数据列分离，避免翻页时重建全部列定义
  const columns: ColumnDef<DatasetItem, unknown>[] = useMemo(() => {
    const rowNumCol: ColumnDef<DatasetItem, unknown> = {
      id: '_row_num',
      size: 60,
      minSize: 60,
      maxSize: 60,
      header: () => <Text type="secondary">#</Text>,
      cell: (ctx) => (
        <Text type="secondary" className="tabular-nums">{(page - 1) * pageSize + ctx.row.index + 1}</Text>
      ),
    };
    const actionCol: ColumnDef<DatasetItem, unknown> = {
      id: '_action',
      size: 70,
      minSize: 70,
      maxSize: 70,
      header: '操作',
      cell: (ctx) => (
        <Tooltip title="查看详情">
          <Button type="text" size="small"
            icon={<EyeOutlined />}
            onClick={(e) => { e.stopPropagation(); setSelectedItem(ctx.row.original); }}
          />
        </Tooltip>
      ),
    };
    return [rowNumCol, ...stableColumns, actionCol];
  }, [page, pageSize, stableColumns]);

  // 表格 body 内容缓存 — 避免父组件轮询时不必要的 Virtual DOM diff
  const bodyContent = useMemo(() => {
    const fill = (node: React.ReactNode) => (
      <div ref={tableWrapRef} className="min-h-0 flex-1 overflow-hidden">
        {node}
      </div>
    );

    if (!datasetId) {
      return fill(
        <Flex justify="center" align="center" className="h-full">
          <Empty
            description={datasetMissing
              ? '该运行的数据集已被删除，输出数据不可用。'
              : '该运行未产出数据。可检查输入配置后重新运行，或查看日志了解详情。'}
          />
        </Flex>,
      );
    }

    // 全部列被隐藏 → 提示恢复
    if (effectiveFields.length === 0) {
      return fill(
        <Flex justify="center" align="center" className="h-full">
          <Empty description="已隐藏全部字段列" />
        </Flex>,
      );
    }

    if (outFormat === 'json') {
      return fill(
        <pre className="m-0 h-full max-h-[70vh] overflow-x-auto overflow-y-auto rounded-lg border border-line bg-bg-muted p-6 font-mono text-sm leading-6">{JSON.stringify(datasetItems.map(it => itemData(it)), null, 2)}</pre>,
      );
    }

    if (dsLoading && datasetItems.length === 0) {
      return fill(
        <div className="p-6"><Skeleton active paragraph={{ rows: 5 }} /></div>,
      );
    }

    return <DatasetTable
      datasetItems={datasetItems}
      columns={columns}
      dsLoading={dsLoading}
      page={page}
      pageSize={pageSize}
      datasetTotal={datasetTotal}
      tableWrapRef={tableWrapRef}
      setPage={setPage}
      setPageSize={setPageSize}
      onRowClick={(item) => setSelectedItem(item)}
    />;
  }, [datasetId, datasetMissing, datasetItems, dsLoading, columns, page, pageSize, datasetTotal, outFormat, scrollY, effectiveFields.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <Flex align="center" gap="16px" wrap="wrap" >
        {viewButtons.length > 1 && (
          <Segmented
            value={viewKey}
            onChange={v => setViewKey(v as string)}
            options={viewButtons.map(vb => ({ value: vb.key, label: vb.label }))}
          />
        )}

        <div className="flex-1" />

        {datasetId && (
          <Link
            href={`/v2/datasets/${datasetId}/items/download?format=html&view=${viewKey}&limit=1000&clean=true&token=${getToken()}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            在新标签页中预览
          </Link>
        )}

        <Segmented
          value={outFormat}
          onChange={v => setOutFormat(v as 'table' | 'json')}
          options={[
            { value: 'table', label: '表格' },
            { value: 'json', label: 'JSON' },
          ]}
          size="small"
        />
      </Flex>

      {bodyContent}

      <Drawer
        title={selectedItem ? `条目详情 #${selectedItem.index}` : ''}
        open={!!selectedItem}
        onClose={() => setSelectedItem(null)}
        width={1100}
        styles={{ body: { padding: 16 } }}
      >
        {selectedItem && <ItemDetail item={selectedItem} />}
      </Drawer>
    </div>
  );
}

// ==================== DatasetTable：@tanstack/react-table 自绘表格 ====================

interface DatasetTableProps {
  datasetItems: DatasetItem[]
  columns: ColumnDef<DatasetItem, unknown>[]
  dsLoading: boolean
  page: number
  pageSize: number
  datasetTotal: number
  scrollY?: number
  tableWrapRef: React.RefObject<HTMLDivElement | null>
  setPage: (p: number | ((p: number) => number)) => void
  setPageSize: (ps: number) => void
  onRowClick: (item: DatasetItem) => void
}

/** @tanstack/react-table 自绘表格（替代 antd Table） */
function DatasetTable({
  datasetItems, columns, dsLoading, page, pageSize, datasetTotal,
  tableWrapRef, setPage, setPageSize, onRowClick,
}: DatasetTableProps) {
  const table = useReactTable({
    data: datasetItems,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div ref={tableWrapRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-sm" style={{ tableLayout: 'fixed', minWidth: 900 }}>
          <thead className="sticky top-0 z-10 bg-bg-muted">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-line">
                {hg.headers.map((header, idx) => {
                  // 最后一列（操作列）固定在右侧，横向滚动时不随内容移动
                  const isLast = idx === hg.headers.length - 1;
                  return (
                    <th
                      key={header.id}
                      className={`th !py-2 font-medium${isLast ? ' sticky right-0 z-20 !bg-bg-muted' : ''}`}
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
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="cursor-pointer border-b border-line transition-colors hover:bg-bg-muted"
                onClick={() => onRowClick(row.original)}
              >
                {row.getVisibleCells().map((cell, idx) => {
                  const isLast = idx === row.getVisibleCells().length - 1;
                  return (
                    <td key={cell.id} className={`td !py-1.5 align-middle${isLast ? ' sticky right-0 z-10 !bg-surface' : ''}`}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            ))}
            {table.getRowModel().rows.length === 0 && !dsLoading && (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center">
                  <Empty description="暂无数据" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {datasetTotal > 0 && (
        <Flex justify="flex-end" className="border-t border-line px-3 py-2">
          <Pagination
            current={page}
            pageSize={pageSize}
            total={datasetTotal}
            onChange={(p, ps) => { setPage(p); if (ps !== pageSize) setPageSize(ps); }}
            showSizeChanger
            pageSizeOptions={[10, 25, 50, 100, 500, 1000]}
            showQuickJumper
            showTotal={(total) => `共 ${total} 条`}
            size="small"
          />
        </Flex>
      )}
    </div>
  );
}
