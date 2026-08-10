'use client';

/**
 * 数据质检 — GET /v2/gov/sites/:id/reports
 *
 * 每次解析 run 结束后自动生成：命中率（解析成功率）/ 空值率（required 字段缺失）/
 * 完整性（数据量环比）/ 疑似改版提示；问题分级 warn / fail。
 */

import {
  Alert, Button, Empty, Space, Spin, Table, Tag, Tooltip, Typography,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { apiFetch } from '@/lib/api-client';
import { api } from '@/utils/resource';
import { fmtDateTime } from '@/utils/format';

const { Text, Title } = Typography;

interface QualityIssue {
  type: 'hitRate' | 'emptyRate' | 'completeness' | 'siteChange';
  level: 'warn' | 'fail';
  message: string;
}

interface QualityReport {
  id: string;
  runId: string;
  scenario: string;
  status: 'pass' | 'warn' | 'fail';
  metrics: {
    hitRate: number | null;
    emptyRate: number | null;
    totalItems: number;
    prevItems: number;
    dropRate: number | null;
    newItems: number;
  };
  thresholds: { minHitRate: number; maxEmptyRate: number; completenessDrop: number };
  issues: QualityIssue[];
  createdAt: string;
}

const STATUS_META: Record<string, { color: string; label: string }> = {
  pass: { color: 'success', label: '通过' },
  warn: { color: 'warning', label: '警告' },
  fail: { color: 'error', label: '异常' },
};

const pct = (n: number | null): string => (n === null ? '-' : `${Math.round(n * 100)}%`);

const ISSUE_TYPE_LABEL: Record<string, string> = {
  hitRate: '命中率',
  emptyRate: '空值率',
  completeness: '完整性',
  siteChange: '疑似改版',
};

const PAGE_SIZE = 10;

export default function CrawlerQualityPage() {
  const { crawlerId = '' } = useParams();
  const [items, setItems] = useState<QualityReport[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('offset', String((page - 1) * PAGE_SIZE));
      params.set('limit', String(PAGE_SIZE));
      const data = await apiFetch<{ items: QualityReport[]; total: number }>(
        `${api.govSiteReports(crawlerId)}?${params.toString()}`,
      );
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch { /* apiFetch 已统一提示 */ } finally {
      setLoading(false);
    }
  }, [crawlerId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const latest = items[0];

  return (
    <div className="p-7">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <Title level={4} className="m-0 font-[650]">数据质检</Title>
          <Text type="secondary">每次解析 run 自动出报告：命中率 / 空值率 / 数据量环比 / 疑似改版提示</Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
      </div>

      {latest && (
        <Alert
          className="mb-4"
          type={latest.status === 'fail' ? 'error' : latest.status === 'warn' ? 'warning' : 'success'}
          showIcon
          message={
            <Space wrap>
              <span>最近报告（{fmtDateTime(latest.createdAt)}）</span>
              <Tag color={STATUS_META[latest.status].color}>{STATUS_META[latest.status].label}</Tag>
              <span>命中率 {pct(latest.metrics.hitRate)}</span>
              <span>空值率 {pct(latest.metrics.emptyRate)}</span>
              <span>数据量 {latest.metrics.totalItems}（上轮 {latest.metrics.prevItems}）</span>
              <span>本轮新增 {latest.metrics.newItems}</span>
            </Space>
          }
          description={
            latest.issues.length
              ? latest.issues.map((i, idx) => (
                  <div key={idx}>
                    <Tag color={i.level === 'fail' ? 'red' : 'orange'}>{ISSUE_TYPE_LABEL[i.type] ?? i.type}</Tag>
                    {i.message}
                  </div>
                ))
              : '全部指标达标，数据健康'
          }
        />
      )}

      <Spin spinning={loading}>
        <Table<QualityReport>
          rowKey="id"
          dataSource={items}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total,
            showSizeChanger: false,
            showTotal: (t) => `共 ${t} 份报告`,
            onChange: (p) => setPage(p),
          }}
          locale={{ emptyText: <Empty description="暂无质检报告（解析 run 后自动生成）" /> }}
          columns={[
            {
              title: '时间',
              dataIndex: 'createdAt',
              width: 170,
              render: (t: string) => fmtDateTime(t),
            },
            {
              title: '状态',
              dataIndex: 'status',
              width: 90,
              render: (s: string) => <Tag color={STATUS_META[s]?.color ?? 'default'}>{STATUS_META[s]?.label ?? s}</Tag>,
            },
            {
              title: '命中率',
              key: 'hitRate',
              width: 100,
              render: (_, r) => pct(r.metrics.hitRate),
            },
            {
              title: '空值率',
              key: 'emptyRate',
              width: 100,
              render: (_, r) => pct(r.metrics.emptyRate),
            },
            {
              title: '数据量',
              key: 'items',
              width: 130,
              render: (_, r) => `${r.metrics.totalItems}${r.metrics.prevItems ? ` / 上轮 ${r.metrics.prevItems}` : ''}`,
            },
            {
              title: '本轮新增',
              dataIndex: ['metrics', 'newItems'],
              width: 90,
            },
            {
              title: '问题',
              dataIndex: 'issues',
              render: (issues: QualityIssue[]) =>
                issues.length ? (
                  <Space wrap>
                    {issues.map((i, idx) => (
                      <Tooltip key={idx} title={i.message}>
                        <Tag color={i.level === 'fail' ? 'red' : 'orange'}>{ISSUE_TYPE_LABEL[i.type] ?? i.type}</Tag>
                      </Tooltip>
                    ))}
                  </Space>
                ) : (
                  <Text type="secondary" style={{ fontSize: 12 }}>无</Text>
                ),
            },
          ]}
        />
      </Spin>
    </div>
  );
}
