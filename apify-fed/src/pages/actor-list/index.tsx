'use client';

/**
 * Apify Actors 列表页 — 已迁移至 Refine 数据层
 *
 * 职责单一：
 * - 工具函数：纯函数，无副作用
 * - useActorFilters：筛选/分页/选择 状态管理
 * - RecentlyUsedTab：薄层编排，组合 Refine Hook + 列配置 + JSX
 * - ActorsListPage：Tab 容器
 *
 * 与 Refine 集成要点：
 * - useTable 替换 useActorList（数据获取）
 * - useList 替换 useBookmarks（只读）
 * - useCreate / useDelete 替换 addBookmark / removeBookmark
 * - useDelete.mutateAsync 替换批量删除手写 fetch 循环
 * - useInvalidate 替换手动 refresh 调用
 */

import {
  StarOutlined, StarFilled, SearchOutlined, CodeOutlined, ReloadOutlined, CloseOutlined,
} from '@ant-design/icons';
import { useTable, useList, useCreate, useDelete, useInvalidate } from '@refinedev/core';
import {
  App, Table, Typography, Tag, Button, Space, Flex,
  Empty, Input, Avatar, Select, Switch, Card, Badge,
} from 'antd';
import type { BadgeProps } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';

import { Page } from '@/components';
import type { PageTab } from '@/components';
import type { Actor } from '@/types';

import IssuesTab from './IssuesTab';

const { Text } = Typography;

// ─── 工具函数 ───

/** 格式化时间 */
function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

/** Actor 类别 → 颜色 */
function categoryColor(category: string): string {
  const map: Record<string, string> = {
    scraper: '#246dff', crawler: '#22b455',
    api: '#d48806', automation: '#722ed1', custom: '#999',
  };
  return map[category] || map.custom;
}

/** 资源类型 → Tag 颜色 */
function sourceTypeColor(t: string): string {
  const map: Record<string, string> = {
    script: 'blue', http: 'green', browser: 'purple', crawlee: 'orange',
  };
  return map[t] || 'default';
}

/** 运行状态 → antd Badge 语义色 */
const STATUS_CONF: Record<string, { status: BadgeProps['status']; label: string }> = {
  succeeded: { status: 'success', label: '成功' },
  failed: { status: 'error', label: '失败' },
  running: { status: 'processing', label: '运行中' },
  pending: { status: 'warning', label: '等待中' },
  aborted: { status: 'default', label: '已中止' },
  timeout: { status: 'error', label: '超时' },
};

function statusConf(status: string): { status: BadgeProps['status']; label: string } {
  return STATUS_CONF[status.toLowerCase()] ?? { status: 'default', label: status };
}

// ─── Hook：筛选/分页/选择 状态管理 ───

function useActorFilters(actors: Actor[], bmSet: Set<string>) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [sourceTypeFilter, setSourceTypeFilter] = useState<string | undefined>();
  const [bmFilter, setBmFilter] = useState(false);
  const [pageNum, setPageNum] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  /** 修改过滤条件时重置页码和选中行 */
  const applyFilter = useCallback(<T, >(setter: (v: T) => void, value: T) => {
    setter(value);
    setPageNum(1);
    setSelectedRowKeys([]);
  }, []);

  const filtered = useMemo(() => {
    let result = actors;
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(a =>
        a.name.toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q),
      );
    }
    if (statusFilter) result = result.filter(a => a.lastRunStatus === statusFilter);
    if (sourceTypeFilter) result = result.filter(a => a.sourceType === sourceTypeFilter);
    if (bmFilter) result = result.filter(a => bmSet.has(a.id));
    return result;
  }, [actors, search, statusFilter, sourceTypeFilter, bmFilter, bmSet]);

  const paged = useMemo(
    () => filtered.slice((pageNum - 1) * pageSize, pageNum * pageSize),
    [filtered, pageNum, pageSize],
  );

  return {
    search, setSearch: (v: string) => applyFilter(setSearch, v),
    statusFilter, setStatusFilter: (v: string | undefined) => applyFilter(setStatusFilter, v),
    sourceTypeFilter, setSourceTypeFilter: (v: string | undefined) => applyFilter(setSourceTypeFilter, v),
    bmFilter, setBmFilter: (v: boolean) => applyFilter(setBmFilter, v),
    pageNum, setPageNum,
    pageSize, setPageSize,
    selectedRowKeys, setSelectedRowKeys,
    filtered, paged,
  };
}

// ─── 单元格渲染函数（纯函数，降低列定义嵌套深度） ───

/** 名称 + 书签 + 头像列 */
function renderNameCell(
  record: Actor,
  isBookmarked: boolean,
  onToggle: (id: string) => void,
  onNavigate: (path: string) => void,
) {
  return (
    <Flex align="center" gap={8}>
      <Button
        type="text" size="small"
        icon={isBookmarked ? <StarFilled className="text-star" /> : <StarOutlined />}
        onClick={(e) => { e.stopPropagation(); onToggle(record.id); }}
        className="p-0 min-w-[20px]"
      />
      <Avatar
        size={28} icon={<CodeOutlined />}
        style={{ backgroundColor: categoryColor(record.category), flexShrink: 0 }}
      >
        {record.name[0]?.toUpperCase()}
      </Avatar>
      <div>
        <a onClick={() => onNavigate(`/apify/actors/${record.id}`)} className="font-medium">
          {record.name}
        </a>
        <br />
        <Text type="secondary" className="text-xs">{record.id}</Text>
      </div>
    </Flex>
  );
}

/** 资源类型标签 */
function renderSourceTypeCell(sourceType: string) {
  return <Tag color={sourceTypeColor(sourceType)}>{sourceType || '—'}</Tag>;
}

/** 上次运行时间 */
function renderLastRunCell(t: string) {
  return <Text type="secondary">{fmtTime(t)}</Text>;
}

/** 运行状态 */
function renderStatusCell(status: string) {
  if (!status) return <Text type="secondary">—</Text>;
  const conf = statusConf(status);
  return <Badge status={conf.status} text={conf.label} />;
}

// ─── 列配置工厂 ───

function createActorColumns(
  navigate: ReturnType<typeof useNavigate>,
  bmSet: Set<string>,
  toggleBookmark: (id: string) => void,
): ColumnsType<Actor> {
  const allColumns: ColumnsType<Actor> = [
    {
      title: '名称', key: 'name',
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (_, record) => renderNameCell(record, bmSet.has(record.id), toggleBookmark, navigate),
    },
    {
      title: '总运行数', dataIndex: 'totalRuns', key: 'totalRuns',
      sorter: (a, b) => (a.totalRuns || 0) - (b.totalRuns || 0),
      responsive: ['md' as const],
      render: (count: number, record: Actor) => (
        <a onClick={() => navigate(`/apify/actors/${record.id}/runs`)} className="font-medium">
          {count || 0}
        </a>
      ),
    },
    {
      title: '类型', key: 'sourceType',
      sorter: (a, b) => (a.sourceType || '').localeCompare(b.sourceType || ''),
      responsive: ['md' as const],
      render: (_, record) => renderSourceTypeCell(record.sourceType),
    },
    {
      title: '上次运行', dataIndex: 'lastRunAt', key: 'lastRunAt',
      sorter: (a, b) => (a.lastRunAt || '').localeCompare(b.lastRunAt || ''),
      responsive: ['lg' as const],
      render: (t: string) => renderLastRunCell(t),
    },
    {
      title: '状态', dataIndex: 'lastRunStatus', key: 'lastRunStatus',
      sorter: (a, b) => (a.lastRunStatus || '').localeCompare(b.lastRunStatus || ''),
      render: (status: string) => renderStatusCell(status),
    },
  ];

  return allColumns;
}

// ─── 最近使用 Tab ───

function RecentlyUsedTab() {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const invalidate = useInvalidate();
  const { mutateAsync: deleteActor } = useDelete();
  const { mutateAsync: createBm } = useCreate();
  const { mutateAsync: deleteBm } = useDelete();

  // ── 1) Refine useTable：获取 Actor 列表数据 ──
  const { tableQuery } = useTable<Actor>({
    resource: 'actors',
    pagination: { mode: 'client', pageSize: 20 },
  });
  const { data: tableData, isLoading, refetch } = tableQuery ?? {};
  const actors = (tableData?.data ?? []) as Actor[];

  // ── 2) Refine useList：获取书签列表 ──
  const { result: bmResult } = useList({
    resource: 'bookmarks',
    pagination: { mode: 'off' },
  });
  const bmSet = useMemo(() => {
    const items = (bmResult?.data ?? []) as { actorId: string }[];
    return new Set(items.map(item => item.actorId));
  }, [bmResult]);

  // ── 3) 筛选/分页/选择状态（保持原有 client 端逻辑） ──
  const {
    search, setSearch,
    statusFilter, setStatusFilter,
    sourceTypeFilter, setSourceTypeFilter,
    bmFilter, setBmFilter,
    pageNum, setPageNum,
    pageSize, setPageSize,
    selectedRowKeys, setSelectedRowKeys,
    filtered, paged,
  } = useActorFilters(actors, bmSet);

  const tableContainerRef = useRef<HTMLDivElement>(null);
  /** 书签切换进行中标记 — 防止快速双击产生重复书签（后端无唯一约束） */
  const bmPendingRef = useRef<Set<string>>(new Set());

  /** 活跃筛选条件数 */
  const activeFilterCount = [search, statusFilter, sourceTypeFilter, bmFilter].filter(Boolean).length;

  /** 切换书签 */
  const toggleBookmark = useCallback(async (id: string) => {
    if (bmPendingRef.current.has(id)) return;
    bmPendingRef.current.add(id);
    try {
      if (bmSet.has(id)) {
        await deleteBm({ resource: 'bookmarks', id });
      } else {
        await createBm({ resource: 'bookmarks', values: { actorId: id } });
      }
      invalidate({ resource: 'bookmarks', invalidates: ['list'] });
    } catch {
      message.error('操作失败');
    } finally {
      bmPendingRef.current.delete(id);
    }
  }, [bmSet, deleteBm, createBm, invalidate, message]);

  /** 批量删除 */
  const handleBatchDelete = useCallback(() => {
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${selectedRowKeys.length} 个执行器吗？`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of selectedRowKeys) {
          try {
            await deleteActor({ resource: 'actors', id: id as string, successNotification: false });
            success++;
          } catch { /* 忽略单条失败 */ }
        }
        message.success(`已删除 ${success} 个执行器`);
        setSelectedRowKeys([]);
        // 删除后回收页码：当前页被删空时回退到最后一页
        const lastPage = Math.max(1, Math.ceil((filtered.length - success) / pageSize));
        if (pageNum > lastPage) setPageNum(lastPage);
        refetch();
      },
    });
  }, [selectedRowKeys, deleteActor, modal, message, refetch, filtered.length, pageNum, pageSize]);

  const columns = useMemo(
    () => createActorColumns(navigate, bmSet, toggleBookmark),
    [navigate, bmSet, toggleBookmark],
  );

  /* ── 筛选栏 ── */
  const filterBar = (
    <Card size="small" className="mb-3">
      <Flex justify="space-between" align="flex-start" wrap className="gap-2">
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder="搜索执行器..." allowClear
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-[240px]"
          />
          <Select
            placeholder="运行状态" allowClear
            value={statusFilter} onChange={setStatusFilter}
            className="w-[140px]"
            options={['succeeded', 'failed', 'running', 'pending', 'aborted', 'timeout']
              .map(s => ({ value: s, label: statusConf(s).label }))}
          />
          <Select
            placeholder="类型" allowClear
            value={sourceTypeFilter} onChange={setSourceTypeFilter}
            className="w-[120px]"
            options={[
              { value: 'script', label: '脚本' },
              { value: 'http', label: 'HTTP' },
              { value: 'browser', label: '浏览器' },
              { value: 'crawlee', label: 'Crawlee' },
            ]}
          />
          <Space>
            <Switch size="small" checked={bmFilter} onChange={setBmFilter} />
            <Text type="secondary" className="text-sm">仅收藏</Text>
          </Space>

          <Button
            icon={<ReloadOutlined />}
            size="small"
            onClick={() => refetch()}
            loading={isLoading}
            title="刷新数据"
          />

          {selectedRowKeys.length > 0 && (
            <Space size={4} wrap>
              <Button
                type="text" size="small"
                icon={<CloseOutlined />}
                onClick={() => setSelectedRowKeys([])}
                title="清空选择"
              />
              <Text type="secondary">已选 {selectedRowKeys.length} 项</Text>
              <Button danger size="small" onClick={handleBatchDelete}>批量删除</Button>
            </Space>
          )}
        </Space>

        <Space>
          {activeFilterCount > 0 ? (
            <Badge count={activeFilterCount} size="small" className="bg-primary">
              <Text type="secondary" className="font-medium whitespace-nowrap px-2">
                {filtered.length} 个执行器
              </Text>
            </Badge>
          ) : (
            <Text type="secondary" className="font-medium whitespace-nowrap">
              {filtered.length} 个执行器
            </Text>
          )}
        </Space>
      </Flex>
    </Card>
  );

  return (
    <div ref={tableContainerRef}>
      {filterBar}
      <Table<Actor>
        rowKey="id"
        columns={columns}
        dataSource={paged}
        loading={isLoading}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: pageNum, pageSize,
          total: filtered.length,
          onChange: (p, ps) => {
            setPageNum(p);
            setPageSize(ps);
            setTimeout(() => {
              tableContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 0);
          },
          showSizeChanger: true, showQuickJumper: true,
          showTotal: (total) => `共 ${total} 条`,
          pageSizeOptions: [10, 20, 50, 100],
        }}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys) => setSelectedRowKeys(keys),
        }}
        onRow={(record) => ({
          className: 'cursor-pointer',
          onClick: (e) => {
            // 复选框/书签/链接等交互元素不触发整行导航（复选框点击会冒泡到行）
            if ((e.target as HTMLElement).closest('.ant-table-selection-column, a, button, input, .ant-checkbox')) return;
            navigate(`/apify/actors/${record.id}`);
          },
        })}
        locale={{
          emptyText: (
            <Empty
              description={
                activeFilterCount > 0
                  ? '没有匹配的执行器，请调整筛选条件'
                  : '暂无执行器'
              }
            >
              {activeFilterCount === 0 && (
                <Button type="primary" onClick={() => navigate('/apify/actors/new')}>
                  新建执行器
                </Button>
              )}
            </Empty>
          ),
        }}
        size="small"
      />
    </div>
  );
}

// ─── 主页面 ───

const TAB_ITEMS: PageTab[] = [
  { key: 'recently-used', label: '最近使用与收藏' },
  { key: 'issues', label: '问题' },
];

export default function ActorsListPage() {
  const navigate = useNavigate();

  const [tab, setTab] = useState('recently-used');

  return (
    <Page
      title="执行器"
      actions={(
        <Space>
          <Button onClick={() => navigate('/apify/store')}>前往商店</Button>
          <Button type="primary" onClick={() => navigate('/apify/actors/new')}>新建执行器</Button>
          <Button>API</Button>
        </Space>
      )}
      tabs={TAB_ITEMS}
      activeTab={tab}
      onTabChange={setTab}
    >
      {tab === 'issues' ? <IssuesTab /> : <RecentlyUsedTab />}
    </Page>
  );
}
