'use client';

/**
 * 行业 → 招投标：垂直领域管理台
 *
 * 上半区：招投标垂直爬虫列表（template_id=tender 的站点，状态/最近运行/详情入口）
 * 下半区：公告台账（/v2/gov/tenders/items 多维筛选 + 服务端分页 + 项目时间线 + 台账导出）
 */

import {
  Button, Card, Col, DatePicker, Empty, Form, Input, InputNumber, Modal, Row, Select,
  Space, Spin, Table, Tag, Tooltip, Typography,
} from 'antd';
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { StatCard, StatusChip, toneFromStatus } from '@/components';
import { apiFetch, apiFetchSilent, getToken } from '@/lib/api-client';
import type { Crawler } from '@/types';
import { api, buildQuery } from '@/utils/resource';
import { fmtDateTime } from '@/utils/format';

const { Text, Title } = Typography;

/** 招投标垂直地区（存量站点回填自 crawler.region；空表期仍可筛选，不依赖数据 distinct） */
const TENDER_REGIONS = ['永州市', '郴州市', '张家界市', '衡阳市', '长沙市', '湖南省'];

/** 公告类型（对齐 gov-template scenarios.ts tender 字段说明） */
const TENDER_TYPES = [
  '招标公告', '资格预审', '澄清答疑', '变更公告', '中标候选人', '中标结果', '流标废标', '单一来源',
];

interface TenderItem {
  datasetItemId: string;
  crawlerId: string;
  region: string;
  title: string;
  tenderNo: string;
  tenderType: string;
  publisher: string;
  publishAt: string;
  budgetAmount: number;
  winAmount: number;
  data?: Record<string, any>;
  attachments?: Array<{ name: string; url: string; status: string }>;
}

interface TenderFilter {
  crawlerId?: string;
  tenderType?: string;
  region?: string;
  /** 表单专用：日期范围（落库为 dateFrom/dateTo，不直接进 API 查询） */
  dateRange?: [dayjs.Dayjs, dayjs.Dayjs];
  dateFrom?: string;
  dateTo?: string;
  minAmount?: number;
  maxAmount?: number;
  keyword?: string;
}

const PAGE_SIZE = 20;

const fmtMoney = (v?: number | string | null): string => {
  const n = Number(v ?? 0);
  return n ? n.toLocaleString('zh-CN') : '—';
};

export default function TenderLedgerPage() {
  const navigate = useNavigate();
  const [form] = Form.useForm<TenderFilter>();

  const [sites, setSites] = useState<Crawler[]>([]);
  const [ledger, setLedger] = useState<{ items: TenderItem[]; total: number }>({ items: [], total: 0 });
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [recent30, setRecent30] = useState<number | null>(null);
  const [filters, setFilters] = useState<TenderFilter>({});
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [timeline, setTimeline] = useState<{ open: boolean; projectNo: string; items: TenderItem[]; loading: boolean }>(
    { open: false, projectNo: '', items: [], loading: false },
  );
  const [linkModal, setLinkModal] = useState<{ open: boolean; item: TenderItem | null; projectNo: string; saving: boolean }>(
    { open: false, item: null, projectNo: '', saving: false },
  );

  /* ---- 垂直爬虫 ---- */
  const loadSites = useCallback(async () => {
    try {
      const d = await apiFetch<{ items: Crawler[] }>(api.crawlers);
      setSites((d.items ?? []).filter((c) => c.templateId === 'tender'));
    } catch {
      /* apiFetch 已统一提示 */
    }
  }, []);

  /* ---- 台账统计（无筛选 limit=1 取 total，零后端聚合） ---- */
  const loadStats = useCallback(async () => {
    try {
      const [all, recent] = await Promise.all([
        apiFetchSilent<{ total: number }>(`${api.tenderItems}?limit=1`),
        apiFetchSilent<{ total: number }>(
          `${api.tenderItems}${buildQuery({ dateFrom: dayjs().subtract(30, 'day').format('YYYY-MM-DD'), limit: 1 })}`,
        ),
      ]);
      setTotalCount(all?.total ?? 0);
      setRecent30(recent?.total ?? 0);
    } catch {
      setTotalCount(0);
      setRecent30(0);
    }
  }, []);

  /* ---- 台账列表 ---- */
  const loadLedger = useCallback(async () => {
    setLoading(true);
    try {
      const { dateRange: _dr, ...query } = filters;
      const qs = buildQuery({
        ...query,
        offset: (page - 1) * PAGE_SIZE,
        limit: PAGE_SIZE,
      });
      const d = await apiFetch<{ items: TenderItem[]; total: number }>(`${api.tenderItems}${qs}`);
      setLedger({ items: d.items ?? [], total: d.total ?? 0 });
    } catch {
      setLedger({ items: [], total: 0 });
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    void loadSites();
    void loadStats();
  }, [loadSites, loadStats]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  /* ---- 筛选 ---- */
  const handleSearch = useCallback(() => {
    const values = form.getFieldsValue();
    const dateRange = values.dateRange as [dayjs.Dayjs, dayjs.Dayjs] | undefined;
    setFilters({
      crawlerId: values.crawlerId || undefined,
      tenderType: values.tenderType || undefined,
      region: values.region || undefined,
      dateFrom: dateRange?.[0]?.format('YYYY-MM-DD'),
      dateTo: dateRange?.[1]?.format('YYYY-MM-DD'),
      minAmount: values.minAmount,
      maxAmount: values.maxAmount,
      keyword: values.keyword?.trim() || undefined,
    });
    setPage(1);
  }, [form]);

  const handleReset = useCallback(() => {
    form.resetFields();
    setFilters({});
    setPage(1);
  }, [form]);

  /* ---- 项目时间线 ---- */
  const openTimeline = useCallback(async (projectNo: string) => {
    if (!projectNo) return;
    setTimeline({ open: true, projectNo, items: [], loading: true });
    try {
      const d = await apiFetch<{ items: TenderItem[] }>(api.tenderProject(projectNo));
      setTimeline({ open: true, projectNo, items: d.items ?? [], loading: false });
    } catch {
      setTimeline({ open: true, projectNo, items: [], loading: false });
    }
  }, []);

  /* ---- 手动补关联 ---- */
  const handleLink = useCallback(async () => {
    const item = linkModal.item;
    const projectNo = linkModal.projectNo.trim();
    if (!item || !projectNo) return;
    setLinkModal((s) => ({ ...s, saving: true }));
    try {
      const d = await apiFetch<{ ok: boolean }>(api.tenderUpdateProject(item.datasetItemId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectNo }),
      });
      if (d?.ok) {
        setLinkModal({ open: false, item: null, projectNo: '', saving: false });
        void loadLedger();
      } else {
        setLinkModal((s) => ({ ...s, saving: false }));
      }
    } catch {
      setLinkModal((s) => ({ ...s, saving: false }));
    }
  }, [linkModal, loadLedger]);

  /* ---- 台账导出（token 直链，沿用 dataset 导出先例） ---- */
  const handleExport = useCallback(() => {
    const { dateFrom, dateTo } = filters;
    const qs = buildQuery({
      crawlerId: filters.crawlerId,
      tenderType: filters.tenderType,
      region: filters.region,
      dateFrom,
      dateTo,
      keyword: filters.keyword,
      token: getToken(),
    });
    window.open(`${api.tenderExport}${qs}`, '_blank');
  }, [filters]);

  const siteColumns = useMemo(() => [
    {
      title: '站点',
      key: 'name',
      render: (_: unknown, r: Crawler) => (
        <a onClick={() => navigate(`/apify/crawlers/${r.id}/config`)}>
          <div className="font-medium">{r.name}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>{r.description || r.id}</Text>
        </a>
      ),
    },
    { title: '地区', dataIndex: 'region', width: 90 },
    {
      title: '场景',
      dataIndex: 'templateId',
      width: 110,
      render: (v: string) => <Tag color="geekblue">{v === 'tender' ? '招投标全量' : v}</Tag>,
    },
    {
      title: '最近运行',
      key: 'lastRun',
      width: 190,
      render: (_: unknown, r: Crawler) =>
        r.lastRunAt ? (
          <Space size={4}>
            <StatusChip label={r.lastRunStatus || '-'} tone={toneFromStatus(r.lastRunStatus)} />
            <Text type="secondary" style={{ fontSize: 12 }}>{fmtDateTime(r.lastRunAt)}</Text>
          </Space>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>未运行</Text>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_: unknown, r: Crawler) => (
        <Button type="link" size="small" onClick={() => navigate(`/apify/crawlers/${r.id}/config`)}>详情</Button>
      ),
    },
  ], [navigate]);

  const ledgerColumns = useMemo(() => [
    {
      title: '公告标题',
      dataIndex: 'title',
      ellipsis: true,
      render: (t: string, r: TenderItem) => {
        const url = r.data?.sourceUrl as string | undefined;
        return url ? (
          <a href={url} target="_blank" rel="noreferrer">{t || '—'}</a>
        ) : (
          <span>{t || '—'}</span>
        );
      },
    },
    {
      title: '项目编号',
      dataIndex: 'tenderNo',
      width: 150,
      render: (no: string) => (
        <a onClick={() => void openTimeline(no)}>{no || '—'}</a>
      ),
    },
    { title: '地区', dataIndex: 'region', width: 80 },
    {
      title: '类型',
      dataIndex: 'tenderType',
      width: 100,
      render: (v: string) => (v ? <Tag color="blue">{v}</Tag> : '—'),
    },
    { title: '发布单位', dataIndex: 'publisher', ellipsis: true, width: 160 },
    { title: '发布时间', dataIndex: 'publishAt', width: 100 },
    {
      title: '预算金额',
      dataIndex: 'budgetAmount',
      width: 100,
      align: 'right' as const,
      render: fmtMoney,
    },
    {
      title: '中标金额',
      dataIndex: 'winAmount',
      width: 100,
      align: 'right' as const,
      render: fmtMoney,
    },
    {
      title: '附件',
      key: 'attachments',
      width: 70,
      render: (_: unknown, r: TenderItem) => {
        const atts = r.attachments ?? [];
        if (!atts.length) return '—';
        return (
          <Tooltip title={atts.map((a) => `${a.name}（${a.status}）`).join('\n')}>
            <span className="cursor-default">{atts.length}</span>
          </Tooltip>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 90,
      render: (_: unknown, r: TenderItem) => (
        <Button type="link" size="small" onClick={() => setLinkModal({ open: true, item: r, projectNo: r.tenderNo ?? '', saving: false })}>
          补关联
        </Button>
      ),
    },
  ], [openTimeline]);

  const stats = useMemo(
    () => [
      { label: '公告总数', value: totalCount ?? '—', sub: '台账索引全量' },
      { label: '近 30 天新增', value: recent30 ?? '—', sub: '发布公告数' },
      { label: '招投标站点', value: sites.length, sub: '垂直爬虫数' },
      { label: '当前筛选命中', value: ledger.total, sub: '本次查询结果' },
    ],
    [totalCount, recent30, sites.length, ledger.total],
  );

  return (
    <div className="p-7">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <Title level={3} className="m-0 font-[650]">招投标</Title>
          <Text type="secondary">公共资源交易/政府采购垂直领域：站点运维 + 公告台账一屏管理</Text>
        </div>
        <Space>
          <Button
            icon={<DownloadOutlined />}
            onClick={handleExport}
            disabled={ledger.total === 0 && !filters.keyword}
          >
            导出台账
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => { void loadSites(); void loadStats(); void loadLedger(); }}
          >
            刷新
          </Button>
        </Space>
      </div>

      <Row gutter={[16, 16]} className="mb-4">
        {stats.map((s) => (
          <Col xs={12} lg={6} key={s.label}>
            <StatCard label={s.label} value={s.value} sub={s.sub} />
          </Col>
        ))}
      </Row>

      <Card size="small" title={`垂直爬虫（${sites.length}）`} className="mb-4">
        <Table<Crawler>
          rowKey="id"
          size="small"
          dataSource={sites}
          pagination={false}
          loading={loading && sites.length === 0}
          locale={{ emptyText: <Empty description="暂无招投标垂直站点，可用「模板建站-招投标全量」新建" /> }}
          columns={siteColumns}
        />
      </Card>

      <Card size="small" title={`公告台账（${ledger.total}）`}>
        <Form<TenderFilter>
          form={form}
          layout="inline"
          className="mb-4 flex flex-wrap gap-y-2"
          onFinish={handleSearch}
        >
          <Form.Item name="crawlerId">
            <Select
              allowClear
              placeholder="站点"
              style={{ width: 160 }}
              options={sites.map((s) => ({ value: s.id, label: s.name }))}
            />
          </Form.Item>
          <Form.Item name="region">
            <Select
              allowClear
              placeholder="地区"
              style={{ width: 110 }}
              options={TENDER_REGIONS.map((r) => ({ value: r, label: r }))}
            />
          </Form.Item>
          <Form.Item name="tenderType">
            <Select
              allowClear
              placeholder="公告类型"
              style={{ width: 120 }}
              options={TENDER_TYPES.map((t) => ({ value: t, label: t }))}
            />
          </Form.Item>
          <Form.Item name="dateRange">
            <DatePicker.RangePicker placeholder={['开始日期', '结束日期']} />
          </Form.Item>
          <Form.Item name="minAmount">
            <InputNumber placeholder="预算≥" style={{ width: 100 }} min={0} />
          </Form.Item>
          <Form.Item name="maxAmount">
            <InputNumber placeholder="预算≤" style={{ width: 100 }} min={0} />
          </Form.Item>
          <Form.Item name="keyword">
            <Input placeholder="标题/编号/单位关键词" style={{ width: 180 }} allowClear />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">查询</Button>
              <Button onClick={handleReset}>重置</Button>
            </Space>
          </Form.Item>
        </Form>

        <Table<TenderItem>
          rowKey="datasetItemId"
          size="small"
          dataSource={ledger.items}
          loading={loading}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: ledger.total,
            showSizeChanger: false,
            showTotal: (t) => `共 ${t} 条`,
          }}
          onChange={(p) => setPage(p.current ?? 1)}
          locale={{
            emptyText: (
              <Empty
                description="暂无公告数据。招投标站点运行采集后自动进入台账（template_id=tender）"
              />
            ),
          }}
          columns={ledgerColumns}
        />
      </Card>

      {/* 项目时间线 */}
      <Modal
        open={timeline.open}
        title={`项目时间线：${timeline.projectNo}`}
        footer={null}
        width={720}
        onCancel={() => setTimeline((s) => ({ ...s, open: false }))}
      >
        <Spin spinning={timeline.loading}>
          {timeline.items.length === 0 && !timeline.loading ? (
            <Empty description="该项目编号暂无关联公告" />
          ) : (
            <div className="max-h-[480px] overflow-auto">
              <div className="relative ml-2 border-l-2 border-blue-200 dark:border-blue-800">
                {timeline.items.map((it, idx) => {
                  const d = it.data ?? {};
                  return (
                    <div key={idx} className="relative mb-4 pl-6">
                      <span className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-blue-500 dark:border-slate-800" />
                      <Space size={6} className="mb-1 flex-wrap">
                        <Tag color="blue">{it.tenderType || '公告'}</Tag>
                        <Text type="secondary" style={{ fontSize: 12 }}>{it.publishAt || ''}</Text>
                        {it.region && <Tag>{it.region}</Tag>}
                      </Space>
                      <div className="mb-1 font-medium">
                        {d.sourceUrl ? (
                          <a href={String(d.sourceUrl)} target="_blank" rel="noreferrer">{it.title || '—'}</a>
                        ) : (
                          it.title || '—'
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-muted dark:text-muted">
                        {d.projectName ? <span>项目：{String(d.projectName)}</span> : null}
                        {d.agency ? <span>代理：{String(d.agency)}</span> : null}
                        {d.winSupplier ? <span>中标：{String(d.winSupplier)}</span> : null}
                        {d.bidOpenAt ? <span>开标：{String(d.bidOpenAt)}</span> : null}
                        {it.budgetAmount ? <span>预算：{fmtMoney(it.budgetAmount)}</span> : null}
                        {it.winAmount ? <span>中标额：{fmtMoney(it.winAmount)}</span> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Spin>
      </Modal>

      {/* 手动补关联 */}
      <Modal
        open={linkModal.open}
        title="补关联项目编号"
        okText="保存"
        confirmLoading={linkModal.saving}
        onOk={() => void handleLink()}
        onCancel={() => setLinkModal({ open: false, item: null, projectNo: '', saving: false })}
      >
        <div className="mb-3">
          <Text type="secondary" style={{ fontSize: 12 }}>公告：{linkModal.item?.title}</Text>
        </div>
        <Input
          placeholder="输入项目编号（招标/变更/中标公告同号串联）"
          value={linkModal.projectNo}
          onChange={(e) => setLinkModal((s) => ({ ...s, projectNo: e.target.value }))}
        />
      </Modal>
    </div>
  );
}
