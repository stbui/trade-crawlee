import { getToken } from '../../lib/api-client';
'use client';

import { SettingOutlined, EyeOutlined } from '@ant-design/icons';
import { Table, Skeleton, Segmented, Tag, Typography, Flex, Empty, Tooltip, Popover, Checkbox, Button, Drawer, Descriptions, Image, Card, Space } from 'antd';
import type { ColumnsType } from 'antd/es/table';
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
    run, datasetId, datasetItems, datasetTotal, dsLoading,
    page, pageSize, setPage, setPageSize,
    viewKey, setViewKey, outFormat, setOutFormat,
    visibleFields, allFields, viewGroups, outputSchema,
  } = props;

  // 运行输出对象（ActorKit.exit(output) 回传），存在时展示在数据集上方
  const runOutput = run?.output;

  // 用户手动隐藏的列，在 viewKey 分组基础上进一步定制
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  // 查看条目详情
  const [selectedItem, setSelectedItem] = useState<DatasetItem | null>(null);

  // 有效列 = visibleFields 去掉用户隐藏的列
  const effectiveFields = useMemo(() => {
    if (hiddenCols.size === 0) return visibleFields;
    return visibleFields.filter(f => !hiddenCols.has(f));
  }, [visibleFields, hiddenCols]);

  // 切换分组视图时重置列定制
  useEffect(() => {
    setHiddenCols(new Set());
  }, [viewKey]);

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
  const stableColumns: ColumnsType<DatasetItem> = useMemo(() => {
    const cols: ColumnsType<DatasetItem> = [];
    effectiveFields.forEach(field => {
      const meta = columnMeta[field] || { coverage: 0, numeric: false, image: false };
      const label = columnLabels[field] || fieldLabel(field);

      cols.push({
        title: () => (
          <Flex align="center" gap={4} wrap="nowrap">
            <Text strong >{label}</Text>
            <Tag className="text-xs">{meta.coverage}%</Tag>
          </Flex>
        ),
        key: field,
        width: meta.image ? 60 : undefined,
        render: (_: unknown, record: DatasetItem) => renderCell(itemData(record)[field]),
      });
    });
    return cols;
  }, [effectiveFields, columnMeta, columnLabels]);

  // 行号列与数据列分离，避免翻页时重建全部列定义
  const columns: ColumnsType<DatasetItem> = useMemo(() => {
    const rowNumCol = {
      title: () => <Text type="secondary">#</Text>,
      key: '_row_num' as const,
      width: 48,
      align: 'center' as const,
      render: (_: unknown, __: unknown, idx: number) => (
        <Text type="secondary">{(page - 1) * pageSize + idx + 1}</Text>
      ),
    };
    const actionCol = {
      title: () => <Text type="secondary">操作</Text>,
      key: '_action' as const,
      width: 56,
      align: 'center' as const,
      render: (_: unknown, record: DatasetItem) => (
        <Tooltip title="查看条目详情">
          <Button type="text" size="small"
            icon={<EyeOutlined />}
            onClick={(e) => { e.stopPropagation(); setSelectedItem(record); }}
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
          <Empty description="该运行未产出数据。可检查输入配置后重新运行，或查看日志了解详情。" />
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

    return (
      <div ref={tableWrapRef} className="min-h-0 flex-1 overflow-hidden">
        <Table<DatasetItem>
          rowKey={(it, i) => it.id || `row-${i}`}
          bordered
          dataSource={datasetItems}
          columns={columns}
          loading={dsLoading}
          pagination={{
            current: page,
            pageSize,
            total: datasetTotal,
            onChange: (p, ps) => { setPage(p); if (ps !== pageSize) setPageSize(ps); },
            showSizeChanger: true,
            pageSizeOptions: [10, 25, 50, 100, 500, 1000],
            showQuickJumper: true,
            showTotal: (total) => `共 ${total} 条`,
            size: 'small',
          }}
          virtual
          tableLayout="fixed"
          size="small"
          scroll={{ x: 'max-content', y: scrollY }}
        />
      </div>
    );
  }, [datasetId, datasetItems, dsLoading, columns, page, pageSize, datasetTotal, outFormat, scrollY, effectiveFields.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {runOutput && typeof runOutput === 'object' && Object.keys(runOutput).length > 0 && (
        <Card size="small" title="运行输出" className="mb-3">
          <pre className="m-0 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-6">
            {JSON.stringify(runOutput, null, 2)}
          </pre>
        </Card>
      )}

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

        {datasetId && allFields.length > 0 && (
          <Popover
            content={
              <div className="min-w-[180px]">
                <Flex justify="space-between" align="center" className="mb-1">
                  <Text type="secondary" className="text-xs">
                    {effectiveFields.length}/{allFields.length} 列显示中
                  </Text>
                  <Space size={0}>
                    <Button type="link" size="small" className="p-1 text-xs" onClick={() => setHiddenCols(new Set())}>
                      全选
                    </Button>
                    <Button type="link" size="small" className="p-1 text-xs" onClick={() => setHiddenCols(new Set(allFields))}>
                      清除
                    </Button>
                  </Space>
                </Flex>
                <div className="max-h-[300px] overflow-auto">
                  {allFields.map(field => {
                    const checked = !hiddenCols.has(field);
                    return (
                      <div key={field} className="py-1">
                        <Checkbox
                          checked={checked}
                          onChange={() => {
                            setHiddenCols(prev => {
                              const next = new Set(prev);
                              if (checked) next.add(field);
                              else next.delete(field);
                              return next;
                            });
                          }}
                        >
                          <Text className="text-xs">{fieldLabel(field)}</Text>
                        </Checkbox>
                      </div>
                    );
                  })}
                </div>
              </div>
            }
            title="列设置"
            trigger="click"
            placement="bottomRight"
          >
            <Button type="text" size="small" icon={<SettingOutlined />}>
              列设置
            </Button>
          </Popover>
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
