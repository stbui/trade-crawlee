'use client';

import {
  LeftOutlined, RightOutlined, CheckOutlined, CloseOutlined,
  LoadingOutlined, DownOutlined, PlusOutlined,
} from '@ant-design/icons';
import { Dropdown, Button, Avatar, Tag, Typography, Divider, Space, Flex, Descriptions, Table, Card, theme } from 'antd';
import type { MenuProps, DescriptionsProps, TableColumnsType } from 'antd';
import { useMemo } from 'react';

import type { Run } from '@/types';

import { fmtBytes } from '../utils';


const { Title, Text } = Typography;
const { useToken } = theme;

interface RunHeaderProps {
  run: Run | null
  prevRun?: string | null
  nextRun?: string | null
  baseRunPath: string
  showDetails: boolean
  onShowDetails: (v: boolean) => void
  onBack: () => void
  onNavigate: (path: string) => void
  onPrevRun?: () => void
  onNextRun?: () => void
  onShowApi: () => void
  onShowExport: () => void
  onShowIntegrate: () => void
  actionMenuItems: MenuProps['items']
  onAction: (key: string) => void
}

export function RunHeader({
  run, prevRun, nextRun, baseRunPath, showDetails, onShowDetails,
  onBack, onNavigate, onPrevRun, onNextRun,
  onShowApi, onShowExport, onShowIntegrate,
  actionMenuItems, onAction,
}: RunHeaderProps) {
  const { token } = useToken();

  if (!run) return null;

  const statusConfig: Record<string, { icon: React.ReactNode; label: string; tagColor: string }> = {
    succeeded: { icon: <CheckOutlined />, label: '完成', tagColor: 'success' },
    running: { icon: <LoadingOutlined />, label: '运行中', tagColor: 'processing' },
    failed: { icon: <CloseOutlined />, label: '失败', tagColor: 'error' },
    aborted: { icon: <CloseOutlined />, label: '已中止', tagColor: 'warning' },
    pending: { icon: <LoadingOutlined />, label: '等待中', tagColor: 'default' },
    timeout: { icon: <CloseOutlined />, label: '超时', tagColor: 'error' },
  };

  const sc = statusConfig[run.status] || statusConfig.pending;

  return (
    <Card variant="borderless" styles={{ body: { padding: token.paddingLG } }}>
      <Space orientation="vertical" size="small" style={{ width: '100%' }}>
        <Flex align="center" gap="small">
          <Button type="text" icon={<LeftOutlined />} onClick={onBack} data-test="actor-job-header-back-button" />
          <Title level={4} style={{ margin: 0, fontWeight: 650 }}>运行</Title>
          <Flex align="center" gap="small">
            <Avatar
              size={20}
              shape="square"
              crossOrigin="anonymous"
              src={run.actorIcon || undefined}
              style={{ borderRadius: 6, flexShrink: 0, backgroundColor: token.colorBgContainer }}
            >
              {(run.actorName || run.actorId || 'A').charAt(0).toUpperCase()}
            </Avatar>
            <Typography.Link
              onClick={e => { e.preventDefault(); onNavigate(`/apify/actors/${run.actorId}`); }}
            >
              {run.actorName || run.actorId}
            </Typography.Link>
            <Tag style={{ margin: 0, fontSize: '1.2rem', borderRadius: 4 }}>执行器</Tag>
          </Flex>

          <Flex gap="small" style={{ marginLeft: '1rem' }}>
            <Button type="text" icon={<LeftOutlined />} disabled={!prevRun} onClick={onPrevRun} title="前一个运行" />
            <Button type="text" icon={<RightOutlined />} disabled={!nextRun} onClick={onNextRun} title="后一个运行" />
          </Flex>

          <Flex align="center" gap="small" style={{ marginLeft: 'auto' }}>
            <Dropdown
              menu={{ items: actionMenuItems, onClick: ({ key }) => onAction(key) }}
              trigger={['click']}
              placement="bottomRight"
            >
              <Button data-test="actor-run-actions-button">
                操作 <DownOutlined style={{ marginLeft: 2 }} />
              </Button>
            </Dropdown>
            <Button onClick={onShowApi}>API</Button>
            <Button onClick={onShowExport} id="data-tracking-output-export" disabled={!run.datasetId}>导出</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={onShowIntegrate}>集成</Button>
          </Flex>
        </Flex>

        <Flex wrap="wrap" gap="middle" align="center" data-test="actor-job-summary">
          <Tag color={sc.tagColor} icon={sc.icon}>
            {sc.label}
          </Tag>
          {run.statusMessage && (
            <>
              <Divider type="vertical" style={{ height: 14, borderInlineStart: '1px solid rgb(228,229,230)' }} />
              <Text ellipsis={{ tooltip: run.statusMessage }}>
                {run.statusMessage}
              </Text>
            </>
          )}

          {run.usageUsd != null && run.usageUsd > 0 && (
            <Text type="secondary">${run.usageUsd.toFixed(3)}</Text>
          )}

          <Divider type="vertical" style={{ height: 16, borderInlineStart: '1px solid rgb(228,229,230)' }} />

          <Text type="secondary">
            {run.startedAt
              ? new Date(run.startedAt).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16)
              : run.createdAt
                ? new Date(run.createdAt).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16)
                : '-'
            }
          </Text>

          <Divider type="vertical" style={{ height: 16, borderInlineStart: '1px solid rgb(228,229,230)' }} />

          <Text type="secondary">
            {run.runTimeSecs != null && run.runTimeSecs > 0
              ? `${run.runTimeSecs.toFixed(1)} s`
              : run.durationMs != null && run.durationMs > 0
                ? `${(run.durationMs / 1000).toFixed(1)} s`
                : '-'}
          </Text>

          {run.status === 'running' && (
            <>
              <Divider type="vertical" style={{ height: 16, borderInlineStart: '1px solid rgb(228,229,230)' }} />
              <Text style={{ fontWeight: 500, color: token.colorPrimary }}>
                数据: {run.itemsCount ?? 0} 条
              </Text>
            </>
          )}

          <Button type="text" size="small" onClick={() => onShowDetails(!showDetails)} style={{ color: token.colorTextTertiary }}>
            显示详情
            <DownOutlined style={{ transition: 'transform 0.12s', transform: `rotate(${showDetails ? 180 : 0}deg)`, marginLeft: 4 }} />
          </Button>
        </Flex>

        {showDetails && <DetailsPanelContent run={run} />}
      </Space>
    </Card>
  );
}

function DetailsPanelContent({ run }: { run: Run }) {
  const { token } = useToken();
  const options = (run.options || {}) as Record<string, any>;
  const events = (run.pricingInfo as any)?.pricingPerEvent?.actorChargeEvents || {};
  const eventEntries = Object.entries(events);
  const charges = run.chargedEventCounts || {};

  const runtimeItems: DescriptionsProps['items'] = useMemo(() => [
    {
      key: 'containerUrl',
      label: '容器地址',
      children: run.containerUrl
        ? <Typography.Link href={run.containerUrl} target="_blank"><Text code copyable>{run.containerUrl}</Text></Typography.Link>
        : <Text type="secondary">-</Text>,
    },
    {
      key: 'build',
      label: '构建',
      children: <>{run.buildNumber ? <Text code>{run.buildNumber}</Text> : <Text type="secondary">-</Text>}{run.buildId && <Text type="secondary" style={{ marginLeft: 8 }}>({run.buildId.slice(0, 8)}…)</Text>}</>,
    },
    {
      key: 'exitCode',
      label: '退出码',
      children: run.exitCode != null && run.exitCode !== 0
        ? <Text type="danger">{run.exitCode}</Text>
        : <Text type="success">{run.exitCode ?? 0}</Text>,
    },
    {
      key: 'origin',
      label: '来源',
      children: <Text>{run.origin || run.triggerType || '-'}</Text>,
    },
    ...(run.userAgent ? [{
      key: 'userAgent',
      label: '用户代理',
      children: <Text code style={{ fontSize: 11 }}>{run.userAgent}</Text>,
    }] : []),
  ], [run]);

  const optionItems: DescriptionsProps['items'] = useMemo(() => {
    const items: DescriptionsProps['items'] = [];
    if (options.timeoutSecs !== undefined) items.push({ key: 'timeout', label: 'Timeout (s)', children: options.timeoutSecs === 0 ? '∞' : options.timeoutSecs });
    if (options.memoryMbytes !== undefined) items.push({ key: 'memory', label: 'Memory (MB)', children: options.memoryMbytes });
    if (options.diskMbytes !== undefined) items.push({ key: 'disk', label: 'Disk (MB)', children: options.diskMbytes });
    if (options.maxTotalChargeUsd !== undefined) items.push({ key: 'maxCharge', label: 'Max charge (USD)', children: `$${options.maxTotalChargeUsd.toFixed(3)}` });
    if (options.build) items.push({ key: 'buildTag', label: '构建标签', children: <Text code>{options.build}</Text> });
    return items;
  }, [options]);

  const resourceItems: DescriptionsProps['items'] = useMemo(() => [
    { key: 'cpu', label: 'CPU 平均 / 峰值', children: `${(run.cpuAvgUsage ?? 0).toFixed(2)}% / ${(run.cpuMaxUsage ?? 0).toFixed(2)}%` },
    { key: 'mem', label: '内存 平均 / 峰值', children: `${fmtBytes(run.memAvgBytes ?? 0)} / ${fmtBytes(run.memMaxBytes ?? 0)}` },
    { key: 'net', label: '网络 接收 / 发送', children: `${fmtBytes(run.netRxBytes ?? 0)} / ${fmtBytes(run.netTxBytes ?? 0)}` },
    { key: 'cu', label: '计算单元', children: (run.computeUnits ?? 0).toFixed(4) },
    { key: 'restart', label: '复活 / 重启', children: `${run.resurrectCount ?? 0} / ${run.restartCount ?? 0}` },
  ], [run]);

  const priceColumns: TableColumnsType = useMemo(() => [
    { title: '事件', dataIndex: 'event', key: 'event', render: (_, record) => (
      <div>
        <Text strong>{record.eventTitle}</Text>
        {record.eventDescription && <Text type="secondary" style={{ display: 'block', fontSize: '1.1rem' }}>{record.eventDescription}</Text>}
      </div>
    ) },
    { title: '单价', dataIndex: 'eventPriceUsd', key: 'unitPrice', align: 'right', render: (v: number) => `$${v.toFixed(4)}` },
    { title: '计数', dataIndex: 'count', key: 'count', align: 'right', render: (v: number) => v },
    { title: '小计', key: 'subtotal', align: 'right', render: (_, record) => (
      <Text style={{ fontVariantNumeric: 'tabular-nums' }}>${(record.eventPriceUsd * record.count).toFixed(4)}</Text>
    ) },
    { title: 'Type', dataIndex: 'type', key: 'type', render: (_, record) => (
      <Text type="secondary" style={{ fontSize: '1.1rem' }}>
        {record.isPrimaryEvent && <Text type="warning" style={{ marginRight: 4 }}>★</Text>}
        {record.isOneTimeEvent ? 'one-time' : 'recurring'}
      </Text>
    ) },
  ], []);

  const priceData = useMemo(() => eventEntries.map(([name, e]) => ({
    key: name,
    event: name,
    eventTitle: e.eventTitle,
    eventDescription: e.eventDescription,
    eventPriceUsd: e.eventPriceUsd,
    count: charges[name] ?? 0,
    isPrimaryEvent: e.isPrimaryEvent,
    isOneTimeEvent: e.isOneTimeEvent,
    type: e.isOneTimeEvent ? 'one-time' : 'recurring',
  })), [eventEntries, charges]);

  const hasOptions = Object.keys(options).length > 0;

  return (
    <Card bordered style={{ margin: '0 2.4rem 1.2rem' }}>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Descriptions title="运行时间" column={2} size="small" items={runtimeItems} />
        {hasOptions && <Descriptions title="选项" column={2} size="small" items={optionItems} />}
        <Descriptions title="资源用量" column={2} size="small" items={resourceItems} />
        {(eventEntries.length > 0 || run.platformBillingModel) && (
          <div>
            <Text strong style={{ display: 'block', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Pricing {run.platformBillingModel && <Text type="secondary" style={{ fontWeight: 400 }}>· {run.platformBillingModel}</Text>}
            </Text>
            {eventEntries.length > 0 ? (
              <Table
                columns={priceColumns}
                dataSource={priceData}
                pagination={false}
                size="small"
                bordered
                summary={() => run.usageUsd !== undefined && run.usageUsd > 0 ? (
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={3} align="right"><Text strong>总计</Text></Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right"><Text strong style={{ color: token.colorPrimary, fontVariantNumeric: 'tabular-nums' }}>${run.usageUsd.toFixed(3)}</Text></Table.Summary.Cell>
                    <Table.Summary.Cell index={2} />
                  </Table.Summary.Row>
                ) : null}
              />
            ) : (
              <Text type="secondary" style={{ fontSize: '1.3rem' }}>无定价事件</Text>
            )}
          </div>
        )}
      </Space>
    </Card>
  );
}
