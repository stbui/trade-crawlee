'use client';

import {
  LeftOutlined, RightOutlined, CheckOutlined, CloseOutlined,
  LoadingOutlined, DownOutlined, PlusOutlined,
  ClockCircleOutlined, FieldTimeOutlined, DollarOutlined, DatabaseOutlined,
} from '@ant-design/icons';
import { Dropdown, Button, Tag, Typography, Space, Flex, theme } from 'antd';
import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';

import type { Run } from '@/types';


const { Text } = Typography;
const { useToken } = theme;

/** 运行时间显示格式 */
function formatTime(ts?: string | null): string {
  return ts
    ? new Date(ts).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16)
    : '-';
}

/** 运行耗时显示格式 */
function formatDuration(run: Run): string {
  if (run.runTimeSecs != null && run.runTimeSecs > 0) return `${run.runTimeSecs.toFixed(1)} s`;
  if (run.durationMs != null && run.durationMs > 0) return `${(run.durationMs / 1000).toFixed(1)} s`;
  return '-';
}

/** 次要信息项：图标 + 标签 + 值；strong 用于运行中的高亮数据 */
function MetaItem({ icon, label, children, show = true, strong = false }: {
  icon: ReactNode; label: string; children: ReactNode; show?: boolean; strong?: boolean;
}) {
  if (!show) return null;
  return (
    <Space size={4} align="center">
      <Text type="secondary" className="text-xs">{icon}</Text>
      <Text type={strong ? undefined : 'secondary'}>{label} {children}</Text>
    </Space>
  );
}

interface RunHeaderProps {
  run: Run | null
  prevRun?: string | null
  nextRun?: string | null
  baseRunPath: string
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
  run, prevRun, nextRun, baseRunPath,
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
    <div>
      <Flex vertical gap={8} className="w-full pb-1">
        {/* 第一行：[←] 标题 [◀][▶] ─── 按钮组（flex:1 撑满右侧） */}
        <Flex align="center" gap={12} className="w-full">
          <Button type="text" size="small" icon={<LeftOutlined />} onClick={onBack} data-test="actor-job-header-back-button" title="返回运行记录" />

          <Flex align="center" gap={8} className="min-w-0">
            <Typography.Link
              onClick={e => { e.preventDefault(); onNavigate(`/apify/actors/${run.actorId}`); }}
              className="text-base font-[650]"
            >
              {run.actorName || run.actorId}
            </Typography.Link>
            <Tag className="m-0 text-xs rounded">执行器</Tag>
            <Tag color={sc.tagColor} icon={sc.icon} className="m-0">
              {sc.label}
            </Tag>
          </Flex>

          <Space size={0}>
            <Button type="text" size="small" icon={<LeftOutlined />} disabled={!prevRun} onClick={onPrevRun} title="前一个运行" />
            <Button type="text" size="small" icon={<RightOutlined />} disabled={!nextRun} onClick={onNextRun} title="后一个运行" />
          </Space>

          <Flex align="center" gap={8} flex="1" justify="flex-end">
            <Dropdown
              menu={{ items: actionMenuItems, onClick: ({ key }) => onAction(key) }}
              trigger={['click']}
              placement="bottomRight"
            >
              <Button data-test="actor-run-actions-button">
                操作 <DownOutlined className="ml-1" />
              </Button>
            </Dropdown>
            <Button onClick={onShowApi}>API</Button>
            <Button onClick={onShowExport} id="data-tracking-output-export" disabled={!run.defaultDatasetId}>导出</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={onShowIntegrate}>集成</Button>
          </Flex>
        </Flex>

        {/* 第二行：运行事实信息（弱化） */}
        <Flex wrap="wrap" align="center" className="pl-1" data-test="actor-job-summary">
          <Flex wrap align="center" gap={8}>
            <MetaItem icon={<ClockCircleOutlined />} label="开始">
              {formatTime(run.startedAt || run.createdAt)}
            </MetaItem>
            <span className="h-3.5 w-px bg-line" />
            <MetaItem icon={<FieldTimeOutlined />} label="耗时">
              {formatDuration(run)}
            </MetaItem>
            <span className="h-3.5 w-px bg-line" />
            <MetaItem
              icon={<DollarOutlined />}
              label="费用"
              show={run.usageUsd != null && run.usageUsd > 0}
            >
              ${run.usageUsd != null ? run.usageUsd.toFixed(3) : '0'}
            </MetaItem>
            {run.status === 'running' && <span className="h-3.5 w-px bg-line" />}
            <MetaItem
              icon={<DatabaseOutlined />}
              label="数据"
              show={run.status === 'running'}
              strong
            >
              <Text style={{ color: token.colorPrimary }}>{run.itemsCount ?? 0} 条</Text>
            </MetaItem>
          </Flex>
        </Flex>
      </Flex>
    </div>
  );
}
