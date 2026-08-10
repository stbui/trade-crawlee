'use client';

/**
 * 政务平台 — 站点运维总览仪表盘
 *
 * GET /v2/gov/sites/overview：健康矩阵 / 统计 / 异常清单 / 磁盘水位 / 近 14 天数据量趋势。
 */

import {
  Alert, Button, Card, Col, Empty, Row, Space, Spin, Table, Tag, Tooltip, Typography,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { StatCard } from '@/components';
import { apiFetch } from '@/lib/api-client';
import { api } from '@/utils/resource';
import { fmtBytes, fmtDateTime } from '@/utils/format';

const { Text, Title } = Typography;

interface OverviewIssue {
  type: string;
  level: 'warn' | 'fail';
  message: string;
}

interface OverviewSite {
  crawlerId: string;
  name: string;
  description: string;
  scenario: string;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  dataItems: number;
  snapshotCount: number;
  attachmentCount: number;
  attachmentPending: number;
  attachmentFailed: number;
  latestReport: { status: string; createdAt: string; failIssues: number } | null;
  health: 'healthy' | 'warning' | 'unhealthy' | 'unknown';
}

interface OverviewData {
  sites: OverviewSite[];
  totals: {
    sites: number; healthy: number; warning: number; unhealthy: number; unknown: number;
    dataItems: number; snapshots: number; attachments: number; attachmentPending: number; attachmentFailed: number;
  };
  disk: { snapshotsBytes: number; attachmentsBytes: number; totalBytes: number };
  trends: Array<{ date: string; count: number }>;
  failIssues: Array<{ crawlerId: string; crawlerName: string; reportStatus: string; createdAt: string; issues: OverviewIssue[] }>;
}

const HEALTH_META: Record<string, { color: string; label: string }> = {
  healthy: { color: 'success', label: '健康' },
  warning: { color: 'warning', label: '告警' },
  unhealthy: { color: 'error', label: '异常' },
  unknown: { color: 'default', label: '未质检' },
};

const SCENARIO_LABEL: Record<string, string> = {
  consultation: '民众咨询答复',
  announcement: '官方公告公示',
  tender: '招投标全量',
  recruitment: '政务招聘',
  personnel: '人事公示',
};

const ISSUE_TYPE_LABEL: Record<string, string> = {
  hitRate: '命中率',
  emptyRate: '空值率',
  completeness: '完整性',
  siteChange: '疑似改版',
};

export default function GovSitesOverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch<OverviewData>(api.govSitesOverview);
      setData(d);
    } catch { /* apiFetch 已统一提示 */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const maxTrend = useMemo(
    () => Math.max(1, ...(data?.trends.map((t) => t.count) ?? [1])),
    [data],
  );

  return (
    <div className="p-7">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <Title level={3} className="m-0 font-[650]">站点总览</Title>
          <Text type="secondary">多站点运行状态、数据总量、异常问题、磁盘水位一屏掌握</Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
          <Button type="primary" onClick={() => navigate('/apify/gov/wizard')}>新建站点</Button>
        </Space>
      </div>

      <Spin spinning={loading}>
        {!data ? (
          <Empty />
        ) : (
          <>
            <Row gutter={[16, 16]} className="mb-4">
              <Col xs={12} lg={4}>
                <StatCard
                  label="站点总数"
                  value={data.totals.sites}
                  sub={
                    <Space size={4}>
                      <Tag color="success">{data.totals.healthy} 健康</Tag>
                      <Tag color="warning">{data.totals.warning} 告警</Tag>
                      <Tag color="error">{data.totals.unhealthy} 异常</Tag>
                    </Space>
                  }
                />
              </Col>
              <Col xs={12} lg={4}>
                <StatCard label="数据总量" value={data.totals.dataItems} sub="dataset 条目数" />
              </Col>
              <Col xs={12} lg={4}>
                <StatCard label="页面快照" value={data.totals.snapshots} sub="历史快照文件数" />
              </Col>
              <Col xs={12} lg={4}>
                <StatCard
                  label="附件归档"
                  value={data.totals.attachments}
                  color={data.totals.attachmentFailed > 0 ? '#f5222d' : undefined}
                  sub={`待下载 ${data.totals.attachmentPending} / 失败 ${data.totals.attachmentFailed}`}
                />
              </Col>
              <Col xs={12} lg={4}>
                <StatCard
                  label="磁盘占用"
                  value={fmtBytes(data.disk.totalBytes)}
                  sub={`快照 ${fmtBytes(data.disk.snapshotsBytes)} / 附件 ${fmtBytes(data.disk.attachmentsBytes)}`}
                />
              </Col>
              <Col xs={12} lg={4}>
                <StatCard
                  label="异常站点"
                  value={data.totals.unhealthy + data.totals.warning}
                  color={data.totals.unhealthy > 0 ? '#f5222d' : undefined}
                  sub="最新质检非通过"
                />
              </Col>
            </Row>

            {data.failIssues.length > 0 && (
              <Card size="small" title="异常与告警清单" className="mb-4">
                <div className="flex flex-col gap-2">
                  {data.failIssues.map((f) => (
                    <Alert
                      key={f.crawlerId}
                      type={f.reportStatus === 'fail' ? 'error' : 'warning'}
                      showIcon
                      message={
                        <Space>
                          <a onClick={() => navigate(`/apify/crawlers/${f.crawlerId}/quality`)}>{f.crawlerName}</a>
                          <Text type="secondary" style={{ fontSize: 12 }}>{fmtDateTime(f.createdAt)}</Text>
                        </Space>
                      }
                      description={
                        <div className="flex flex-col gap-1">
                          {f.issues.map((i, idx) => (
                            <span key={idx}>
                              <Tag color={i.level === 'fail' ? 'red' : 'orange'}>{ISSUE_TYPE_LABEL[i.type] ?? i.type}</Tag>
                              {i.message}
                            </span>
                          ))}
                        </div>
                      }
                    />
                  ))}
                </div>
              </Card>
            )}

            <Row gutter={[16, 16]} className="mb-4">
              <Col span={24}>
                <Card size="small" title={`近 14 天数据量趋势（新增 ${data.trends.reduce((a, t) => a + t.count, 0)} 条）`}>
                  {data.trends.length === 0 ? (
                    <Text type="secondary">暂无数据</Text>
                  ) : (
                    <div className="flex items-end gap-1" style={{ height: 120 }}>
                      {data.trends.map((t) => (
                        <Tooltip key={t.date} title={`${t.date}：${t.count} 条`}>
                          <div
                            className="flex-1 bg-blue-500/70 dark:bg-blue-600/70 rounded-t hover:bg-blue-400"
                            style={{ height: `${Math.max(4, Math.round((t.count / maxTrend) * 100))}%`, minWidth: 14 }}
                          />
                        </Tooltip>
                      ))}
                    </div>
                  )}
                </Card>
              </Col>
            </Row>

            <Table<OverviewSite>
              rowKey="crawlerId"
              dataSource={data.sites}
              pagination={{ pageSize: 20, showSizeChanger: false, showTotal: (t) => `共 ${t} 个站点` }}
              locale={{ emptyText: <Empty description="暂无站点，点击右上角「新建站点」从模板建站" /> }}
              columns={[
                {
                  title: '站点',
                  key: 'name',
                  render: (_, r) => (
                    <a onClick={() => navigate(`/apify/crawlers/${r.crawlerId}/config`)}>
                      <div className="font-medium">{r.name}</div>
                      <Text type="secondary" style={{ fontSize: 12 }}>{r.description || r.crawlerId}</Text>
                    </a>
                  ),
                },
                {
                  title: '场景',
                  dataIndex: 'scenario',
                  width: 110,
                  render: (s: string) => (SCENARIO_LABEL[s] ?? '自定义'),
                },
                {
                  title: '健康',
                  dataIndex: 'health',
                  width: 90,
                  render: (h: string, r) => (
                    <Tooltip title={r.latestReport ? `质检报告 ${r.latestReport.status}（${fmtDateTime(r.latestReport.createdAt)}）` : '尚无质检报告'}>
                      <Tag color={HEALTH_META[h]?.color ?? 'default'}>{HEALTH_META[h]?.label ?? h}</Tag>
                    </Tooltip>
                  ),
                },
                {
                  title: '数据量',
                  dataIndex: 'dataItems',
                  width: 90,
                  sorter: (a, b) => a.dataItems - b.dataItems,
                },
                {
                  title: '快照',
                  dataIndex: 'snapshotCount',
                  width: 80,
                },
                {
                  title: '附件',
                  key: 'attachments',
                  width: 140,
                  render: (_, r) => (
                    <Space size={4}>
                      <span>{r.attachmentCount}</span>
                      {r.attachmentPending > 0 && <Tag color="processing">待{r.attachmentPending}</Tag>}
                      {r.attachmentFailed > 0 && <Tag color="error">败{r.attachmentFailed}</Tag>}
                    </Space>
                  ),
                },
                {
                  title: '最近运行',
                  key: 'lastRun',
                  width: 170,
                  render: (_, r) =>
                    r.lastRunAt ? (
                      <Space size={4}>
                        <Tag color={r.lastRunStatus === 'succeeded' ? 'success' : r.lastRunStatus === 'failed' ? 'error' : 'default'}>
                          {r.lastRunStatus || '-'}
                        </Tag>
                        <Text type="secondary" style={{ fontSize: 12 }}>{fmtDateTime(r.lastRunAt)}</Text>
                      </Space>
                    ) : (
                      <Text type="secondary" style={{ fontSize: 12 }}>未运行</Text>
                    ),
                },
                {
                  title: '操作',
                  width: 100,
                  render: (_, r) => (
                    <Button type="link" size="small" onClick={() => navigate(`/apify/crawlers/${r.crawlerId}/quality`)}>
                      质检
                    </Button>
                  ),
                },
              ]}
            />
          </>
        )}
      </Spin>
    </div>
  );
}
