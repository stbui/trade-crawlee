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

const { Text, Title, Paragraph } = Typography;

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
    <div style={{ background: '#fff', minHeight: '100%' }}>
      {/* 页面头部 */}
      <div style={{ padding: '2.4rem 3.2rem 0' }}>
        <Row justify="space-between" align="middle" style={{ marginBottom: 4 }}>
          <Col>
            <Title level={4} style={{ fontWeight: 650, marginBottom: 4 }}>账单</Title>
            <Paragraph type="secondary" style={{ marginBottom: 0 }}>
              监控用量、查看账单和管理套餐。
            </Paragraph>
          </Col>
          <Col>
            <Button type="primary" icon={<CrownOutlined />} disabled>
              升级套餐
            </Button>
          </Col>
        </Row>
      </div>

      <div style={{ padding: '1.6rem 3.2rem 2.4rem', maxWidth: 1100 }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '6rem 0' }}><Spin size="large" /></div>
        ) : !data ? (
          <Empty description="加载账单失败" />
        ) : (
          <>
            {/* 统计卡片 */}
            <Row gutter={[12, 12]} style={{ marginBottom: '1.6rem' }}>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="当月运行次数"
                    value={usage?.runsCount ?? 0}
                    suffix={<Text type="secondary" style={{ fontSize: 12 }}>次</Text>}
                  />
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {period?.start} ~ {period?.end}
                  </Text>
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="计算单元 (小时)"
                    value={usage?.computeUnits ?? 0}
                    precision={3}
                  />
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    当月运行时累计
                  </Text>
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="数据存储"
                    value={fmtBytes(usage?.storageBytes ?? 0)}
                  />
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    数据集 + KV 存储
                  </Text>
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="当前套餐"
                    value={plan?.name ?? '社区版'}
                    valueStyle={{ fontSize: 18, color: '#22b455' }}
                  />
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {plan?.description ?? '自部署社区版'}
                  </Text>
                </Card>
              </Col>
            </Row>

            {/* 用量明细 + 概览 */}
            <Row gutter={[12, 12]} style={{ marginBottom: '1.6rem' }}>
              <Col xs={24} md={12}>
                <Card size="small" title="用量分类">
                  {breakdown.length === 0 || totalPct === 0 ? (
                    <div style={{ padding: '2rem 0', textAlign: 'center', color: '#999' }}>暂无用量数据</div>
                  ) : (
                    <>
                      {breakdown.map((b: any, i: number) => (
                        <div key={b.category} style={{ marginBottom: '1.2rem' }}>
                          <Flex justify="space-between" style={{ fontSize: 13, marginBottom: 4 }}>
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
                        <div style={{ fontSize: 11, color: '#999' }}>{item.label}</div>
                        <div style={{ fontSize: 15, fontWeight: 600, color: item.color || '#333' }}>
                          {item.value}{item.suffix}
                        </div>
                      </Col>
                    ))}
                  </Row>
                </Card>
              </Col>
            </Row>

            {/* 账单记录 */}
            <div style={{ marginBottom: '1.6rem' }}>
              <Title level={5} style={{ fontWeight: 600, marginBottom: '0.8rem' }}>账单记录</Title>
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
      </div>
    </div>
  );
}
