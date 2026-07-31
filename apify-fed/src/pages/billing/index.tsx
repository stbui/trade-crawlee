'use client';

/**
 * Apify Billing — 账单与用量
 *
 * 数据来源: GET /api/billing
 */

import { CrownOutlined } from '@ant-design/icons';
import { useOne } from '@refinedev/core';
import {
  Button, Card, Row, Col, Typography, Table, Tag, Progress, Spin, Empty, Statistic, Flex,
} from 'antd';
import { useMemo } from 'react';
import { EmptyState, Page, StatCard , StatCardSkeleton } from '@/components';

const { Text, Title, Paragraph } = Typography;

const SmallLabel = ({ children }: { children?: React.ReactNode }) => (
  <span className="text-xs text-neutral-500">{children}</span>
);
const OverviewValue = ({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) => (
  <div className="text-sm font-semibold" style={style}>{children}</div>
);

const COLORS = ['#246dff', '#22b455', '#faad14', '#999'];
const USAGE_COLORS: Record<string, string> = {
  '计算单元': '#246dff',
  '数据存储': '#22b455',
  '构建次数': '#faad14',
  '其他': '#999',
};

function fmtBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function BillingPage() {
  const { query: _q, result } = useOne<any>({ resource: 'billing' });
  const data = result ?? null;
  const loading = _q?.isLoading ?? false;
  const usage = data?.currentUsage;
  const period = data?.billingPeriod;
  const plan = data?.plan;
  const breakdown = data?.usageBreakdown ?? [];
  const invoices = data?.invoices ?? [];

  const totalPct = useMemo(() => breakdown.reduce((s: number, b: any) => s + b.percentage, 0), [breakdown]);

  const invoiceColumns = [
    { title: '编号', dataIndex: 'id', key: 'id', width: 140 },
    { title: '周期', dataIndex: 'period', key: 'period', width: 160 },
    {
      title: '金额', dataIndex: 'amount', key: 'amount', width: 100, className: 'right',
      render: (v: number) => <Text strong>${v?.toFixed(2) ?? '0.00'}</Text>,
    },
    {
      title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (s: string) => {
        if (s === 'paid') return <Tag color="green">已支付</Tag>;
        if (s === 'issued') return <Tag color="orange">待支付</Tag>;
        return <Tag>{s}</Tag>;
      },
    },
    { title: '日期', dataIndex: 'date', key: 'date', width: 120, render: (v: string) => <Text type="secondary">{v}</Text> },
  ];

  return (
    <Page
      title="账单"
      description="监控用量、查看账单和管理套餐。"
      actions={<Button type="primary" icon={<CrownOutlined />} disabled>升级套餐</Button>}
    >
        {loading ? (
          <StatCardSkeleton />
        ) : !data ? (
          <Empty description="加载账单失败" />
        ) : (
          <>
            {/* 统计卡片 */}
            <Row gutter={[12, 12]} className="mb-6">
              <Col xs={12} md={6}>
                <StatCard label="当月运行次数" value={usage?.runsCount ?? 0} sub={period?.start ? `${period?.start} ~ ${period?.end}` : undefined} size="2xl" />
              </Col>
              <Col xs={12} md={6}>
                <StatCard label="计算单元 (小时)" value={usage?.computeUnits ?? 0} sub="当月运行时累计" size="2xl" />
              </Col>
              <Col xs={12} md={6}>
                <StatCard label="数据存储" value={fmtBytes(usage?.storageBytes ?? 0)} sub="数据集 + KV 存储" size="2xl" />
              </Col>
              <Col xs={12} md={6}>
                <StatCard label="当前套餐" value={plan?.name ?? '社区版'} sub={plan?.description ?? '自部署社区版'} size="2xl" color="#22b455" />
              </Col>
            </Row>

            {/* 用量明细 + 概览 */}
            <Row gutter={[12, 12]} className="mb-6">
              <Col xs={24} md={12}>
                <Card size="small" title="用量分类">
                  {breakdown.length === 0 || totalPct === 0 ? (
                    <EmptyState className="py-8">暂无用量数据</EmptyState>
                  ) : (
                    <>
                      {breakdown.map((b: any, i: number) => (
                        <div key={b.category} className="mb-5">
                          <Flex justify="space-between" className="text-sm mb-1">
                            <span>{b.category}</span>
                            <Text strong>{b.percentage}%</Text>
                          </Flex>
                          <Progress
                            percent={b.percentage}
                            showInfo={false}
                            strokeColor={USAGE_COLORS[b.category] || COLORS[i % COLORS.length]}
                            size="small"
                          />
                        </div>
                      ))}
                    </>
                  )}
                </Card>
              </Col>

              <Col xs={24} md={12}>
                <Card size="small" title="用量概览">
                  <Row gutter={[12, 12]}>
                    {[
                      { label: 'Compute Units', value: usage?.computeUnits ?? 0, suffix: 'h' },
                      { label: '运行次数', value: usage?.runsCount ?? 0, suffix: '' },
                      { label: '成功次数', value: usage?.succeededRuns ?? 0, suffix: '', color: '#22b455' },
                      { label: '失败次数', value: usage?.failedRuns ?? 0, suffix: '', color: '#e03c31' },
                      { label: '数据存储', value: fmtBytes(usage?.storageBytes ?? 0), suffix: '' },
                      { label: '构建次数', value: usage?.buildCount ?? 0, suffix: '' },
                      { label: '活跃执行器', value: usage?.activeActors ?? 0, suffix: '个' },
                      { label: '累计运行', value: usage?.totalRuns ?? 0, suffix: '次' },
                    ].map(item => (
                      <Col xs={12} key={item.label}>
                        <SmallLabel>{item.label}</SmallLabel>
                        <OverviewValue style={{ color: item.color || '#333' }}>
                          {item.value}{item.suffix}
                        </OverviewValue>
                      </Col>
                    ))}
                  </Row>
                </Card>
              </Col>
            </Row>

            {/* 账单记录 */}
            <div className="mb-6">
              <Title level={5} className="font-semibold mb-2">账单记录</Title>
              <Table
                dataSource={invoices}
                columns={invoiceColumns}
                rowKey="id"
                pagination={false}
                locale={{ emptyText: <Empty description="暂无账单记录" /> }}
                scroll={{ x: 620 }}
              />
            </div>
          </>
        )}
    </Page>
  );
}
