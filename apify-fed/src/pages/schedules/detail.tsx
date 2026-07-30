'use client';

/**
 * Apify Schedule 详情页
 *
 * 职责单一：
 * - StatCard：统计指标卡片
 * - ActionDisplay：执行动作列表
 * - RecentRunsTable：最近运行子表
 * - InputParamsSection：输入参数展示
 * - ScheduleDetailPage：主页面编排
 */

import {
  ArrowLeftOutlined, PlayCircleOutlined, EditOutlined,
  CopyOutlined, ExportOutlined, DeleteOutlined, MoreOutlined,
  ClockCircleOutlined,
} from '@ant-design/icons';
import { useList } from '@refinedev/core';
import {
  App, Card, Typography, Button, Space, Flex, Tag, Switch, Dropdown,
  Table, Descriptions, Alert, Divider, Row, Col,
} from 'antd';
import type { MenuProps } from 'antd';
import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import PageLoader from '@/components/page-loader';
import type { Schedule, Run, ScheduleAction } from '@/types';

const { Text, Title } = Typography;

// ─── 常量 ───

const STATUS_META: Record<string, { color: string; label: string }> = {
  succeeded: { color: 'green', label: '成功' },
  failed: { color: 'red', label: '失败' },
  running: { color: 'blue', label: '运行中' },
  aborted: { color: 'orange', label: '已中止' },
  pending: { color: 'default', label: '等待中' },
  timeout: { color: 'red', label: '超时' },
};

// ─── 工具函数 ───

function fmtTime(t: string): string {
  if (!t) return '—';
  return new Date(t).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16);
}

function explainCron(cron: string): string {
  if (!cron) return '未设置';
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return cron;
  const [m, h, dom, , dow] = parts;
  const desc: string[] = [];
  if (m.startsWith('*/')) desc.push(`每 ${m.slice(2)} 分钟`);
  else if (m === '*') desc.push('每分钟');
  else if (m !== '*') desc.push(`${m} 分`);
  if (h === '*') desc.push('每小时');
  else if (h.startsWith('*/')) desc.push(`每 ${h.slice(2)} 小时`);
  else desc.push(`${h} 时`);
  if (dom === '*' && dow === '*') desc.push('每天');
  else if (dow !== '*') desc.push(`周${dow}`);
  else if (dom !== '*') desc.push(`${dom} 号`);
  return desc.join('，') || cron;
}

// ─── 统计卡片 ───

function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub: string; color?: string }) {
  return (
    <Card size="small">
      <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
      <StatValue style={{ color }}>{value}</StatValue>
      <Text type="secondary" style={{ fontSize: 12 }}>{sub}</Text>
    </Card>
  );
}

// ─── 执行动作展示 ───

function ActionDisplay({ actions }: { actions: ScheduleAction[] }) {
  if (!actions || actions.length === 0) {
    return <Text type="secondary">未配置执行动作</Text>;
  }
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {actions.map((a, i) => (
        <Card key={i} size="small" style={{ background: '#fafafa' }} bordered>
          <Flex justify="space-between" align="center">
            <Space>
              <Tag color={a.type === 'RUN_ACTOR' ? 'blue' : 'purple'}>
                {a.type === 'RUN_ACTOR' ? 'Actor' : 'Task'}
              </Tag>
              <Text code style={{ fontSize: 12 }}>{a.actorId || a.actorTaskId || '—'}</Text>
            </Space>
            {a.input && Object.keys(a.input).length > 0 && (
              <Text type="secondary" style={{ fontSize: 12 }}>有输入参数</Text>
            )}
          </Flex>
        </Card>
      ))}
    </Space>
  );
}

// ─── 最近运行子表 ───

function RecentRunsTable({ runs, loading, onRowClick }: { runs: Run[]; loading: boolean; onRowClick: (id: string) => void }) {
  return (
    <Table<Run>
      rowKey="id" dataSource={runs} loading={loading}
      scroll={{ x: 600 }} pagination={false}
      locale={{ emptyText: '暂无运行记录' }} size="small"
      onRow={(r) => ({ style: { cursor: 'pointer' }, onClick: () => onRowClick(r.id) })}
      columns={[
        {
          title: '运行 ID', dataIndex: 'id', width: 180,
          render: (id: string) => <Text code style={{ fontSize: 12 }}>{id?.slice(0, 16)}</Text>,
        },
        {
          title: '状态', dataIndex: 'status', width: 120,
          render: (status: string) => {
            const meta = STATUS_META[status] || STATUS_META.pending;
            return <Tag color={meta.color}>{meta.label}</Tag>;
          },
        },
        {
          title: '开始时间', dataIndex: 'startedAt', width: 170,
          render: (t: string) => <Text type="secondary">{fmtTime(t)}</Text>,
        },
        {
          title: '耗时', dataIndex: 'durationMs', width: 100, className: 'r',
          render: (ms: number) => ms ? `${(ms / 1000).toFixed(1)}s` : '—',
        },
        {
          title: '条目数', dataIndex: 'itemsCount', width: 80, className: 'r',
          render: (c: number) => c || 0,
        },
      ]}
    />
  );
}

// ─── 输入参数展示 ───

function InputParamsSection({ actions }: { actions: ScheduleAction[] }) {
  const allInputs = actions?.filter(a => a.input && Object.keys(a.input).length > 0) || [];
  if (allInputs.length === 0) return null;

  return (
    <>
      <Title level={5} style={{ marginBottom: 12 }}>输入参数</Title>
      {allInputs.map((action, i) => (
        <Card key={i} size="small" style={{ marginBottom: 12 }} title={
          <Space>
            <Tag>{action.type === 'RUN_ACTOR' ? 'Actor' : 'Task'}</Tag>
            <Text code>{action.actorId || action.actorTaskId}</Text>
          </Space>
        }>
          <InputParamPre>
            {JSON.stringify(action.input, null, 2)}
          </InputParamPre>
        </Card>
      ))}
    </>
  );
}

// ─── 详情页导航与操作栏 ───

function DetailToolbar({
  schedule,
  onToggle,
  onRunNow,
  onEdit,
  onDuplicate,
  onDelete,
  onExport,
  onBack,
}: {
  schedule: Schedule
  onToggle: (checked: boolean) => void
  onRunNow: () => void
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
  onExport: () => void
  onBack: () => void
}) {
  const moreMenu: MenuProps['items'] = [
    { key: 'duplicate', icon: <CopyOutlined />, label: '复制' },
    { key: 'export', icon: <ExportOutlined />, label: '导出 JSON' },
    { type: 'divider' },
    { key: 'delete', icon: <DeleteOutlined />, label: '删除', danger: true },
  ];

  return (
    <Flex justify="space-between" align="flex-start" style={{ marginBottom: 8 }}>
      <Space>
        <Button icon={<ArrowLeftOutlined />} onClick={onBack} type="text" />
        <Title level={3} style={{ margin: 0 }}>
          {schedule.name || `Schedule ${schedule.id?.slice(0, 8)}`}
        </Title>
      </Space>
      <Space>
        <Switch checkedChildren="启用" unCheckedChildren="暂停" checked={schedule.isEnabled} onChange={onToggle} />
        <Button icon={<PlayCircleOutlined />} onClick={onRunNow}>Run now</Button>
        <Button icon={<EditOutlined />} onClick={onEdit}>编辑</Button>
        <Dropdown
          menu={{ items: moreMenu, onClick: ({ key }) => {
            if (key === 'delete') onDelete();
            else if (key === 'duplicate') onDuplicate();
            else if (key === 'export') onExport();
          } }}
          trigger={['click']}
        >
          <Button icon={<MoreOutlined />} />
        </Dropdown>
      </Space>
    </Flex>
  );
}

// ─── 主页面 ───

export default function ScheduleDetailPage() {
  const { scheduleId } = useParams<{ scheduleId: string }>();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { query: _rq, result: _rr } = useList<Run>({ resource: 'runs', pagination: { mode: 'off' } });
  const runs = (_rr?.data ?? []) as Run[];
  const runsLoading = _rq?.isLoading ?? false;

  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // 加载 schedule 详情
  useEffect(() => {
    if (!scheduleId) return;
    setLoading(true);
    fetch(`/api/schedules/${scheduleId}`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0 && j.data) setSchedule(j.data);
        else setNotFound(true);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [scheduleId]);

  // 关联的运行记录
  const scheduleRuns = useMemo(() => {
    if (!schedule) return [];
    const actorIds = new Set(schedule.actions?.filter(a => a.actorId).map(a => a.actorId) || []);
    return ((runs as Run[]) || []).filter(r => actorIds.has(r.actorId)).slice(0, 20);
  }, [runs, schedule]);

  // 统计数据
  const stats = useMemo(() => {
    if (!scheduleRuns.length) return { total: 0, successRate: 0, avgDur: 0, succeeded: 0, failed: 0 };
    const succeeded = scheduleRuns.filter(r => r.status === 'succeeded').length;
    const failed = scheduleRuns.filter(r => r.status === 'failed' || r.status === 'timeout').length;
    const avgDur = scheduleRuns.reduce((s, r) => s + (r.durationMs || 0), 0) / scheduleRuns.length;
    return {
      total: scheduleRuns.length,
      successRate: Math.round(succeeded / scheduleRuns.length * 100),
      avgDur: Math.round(avgDur / 1000),
      succeeded, failed,
    };
  }, [scheduleRuns]);

  /* ── 操作 Handlers ── */

  const handleToggle = async (checked: boolean) => {
    if (!schedule) return;
    const r = await fetch(`/api/schedules/${schedule.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isEnabled: checked }),
    });
    const j = await r.json();
    if (j.error_code === 0) { message.success(checked ? '已启用' : '已暂停'); setSchedule(prev => prev ? { ...prev, isEnabled: checked } : prev); }
    else message.error(j.msg || '操作失败');
  };

  const handleRunNow = async () => {
    if (!schedule) return;
    if (!schedule.actions || schedule.actions.length === 0) { message.warning('该定时任务没有配置执行动作'); return; }
    let count = 0;
    for (const action of schedule.actions) {
      if (action.type === 'RUN_ACTOR' && action.actorId) {
        try {
          const r = await fetch(`/api/actors/${action.actorId}/runs`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ input: action.input || {} }),
          });
          const j = await r.json();
          if (j.error_code === 0) count++;
        } catch { /* 忽略 */ }
      }
    }
    if (count > 0) message.success(`已触发 ${count} 个运行`);
    else message.error('触发失败');
  };

  const handleDelete = () => {
    if (!schedule) return;
    modal.confirm({
      title: '删除定时任务',
      content: `确定删除「${schedule.name}」吗？此操作不可撤销。`,
      okText: '删除', okButtonProps: { danger: true }, cancelText: '取消',
      onOk: async () => {
        const r = await fetch(`/api/schedules/${schedule.id}`, { method: 'DELETE' });
        const j = await r.json();
        if (j.error_code === 0) { message.success('已删除'); navigate('/apify/schedules'); }
        else message.error(j.msg || '删除失败');
      },
    });
  };

  const handleDuplicate = async () => {
    if (!schedule) return;
    try {
      await fetch('/api/schedules', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${schedule.name} (副本)`, description: schedule.description,
          cronExpression: schedule.cronExpression, timezone: schedule.timezone,
          isEnabled: false, actions: schedule.actions,
        }),
      });
      message.success('已创建副本');
    } catch { message.error('复制失败'); }
  };

  const handleExport = () => {
    if (!schedule) return;
    const blob = new Blob([JSON.stringify(schedule, null, 2)], { type: 'application/json' });


    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${schedule.name || schedule.id}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  /* ── 状态分发 ── */
  if (loading) return <PageLoader />;

  if (notFound || !schedule) {
    return (
      <PageWrap>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/schedules')}>返回</Button>
        </Space>
        <AlertMargin type="warning" message="定时任务不存在或已被删除" />
      </PageWrap>
    );
  }

  return (
    <PageWrap>
      <DetailToolbar
        schedule={schedule}
        onToggle={handleToggle}
        onRunNow={handleRunNow}
        onEdit={() => navigate(`/apify/schedules/${schedule.id}/edit`)}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onExport={handleExport}
        onBack={() => navigate('/apify/schedules')}
      />

      {/* Meta 信息 */}
      <Descriptions size="small" column={4} style={{ marginBottom: 24 }}>
        <Descriptions.Item label="状态">
          <Tag color={schedule.isEnabled ? 'green' : 'red'}>{schedule.isEnabled ? 'Active' : 'Paused'}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Cron">
          <CronTag icon={<ClockCircleOutlined />}>{schedule.cronExpression || '—'}</CronTag>
          <Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>{explainCron(schedule.cronExpression)}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="时区">{schedule.timezone || '—'}</Descriptions.Item>
        <Descriptions.Item label="创建时间">
          {schedule.createdAt ? new Date(schedule.createdAt).toLocaleDateString('sv-SE') : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="排他模式">
          {schedule.isExclusive ? <Tag color="purple">启用</Tag> : <Text type="secondary">关闭</Text>}
        </Descriptions.Item>
      </Descriptions>

      {schedule.description && (
        <Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>{schedule.description}</Text>
      )}

      {/* 概览卡片 */}
      <Title level={5} style={{ marginBottom: 12 }}>概览</Title>
      <Row gutter={[12, 12]} style={{ marginBottom: 24 }}>
        <Col xs={12} sm={6}>
          <StatCard label="总运行数" value={stats.total} sub="历史运行次数" />
        </Col>
        <Col xs={12} sm={6}>
          <StatCard label="成功率" value={`${stats.successRate}%`} sub={`${stats.succeeded} 成功 / ${stats.failed} 失败`} color="#22b455" />
        </Col>
        <Col xs={12} sm={6}>
          <StatCard label="平均耗时" value={`${stats.avgDur}s`} sub="平均执行时间" />
        </Col>
        <Col xs={12} sm={6}>
          <StatCard label="下次运行" value={fmtTime(schedule.nextRunAt)} sub="下次计划运行" />
        </Col>
      </Row>

      {/* 执行动作列表 */}
      <Title level={5} style={{ marginBottom: 12 }}>执行动作</Title>
      <Card size="small" style={{ marginBottom: 24 }}>
        <ActionDisplay actions={schedule.actions} />
      </Card>

      {/* 最近运行 */}
      <Title level={5} style={{ marginBottom: 12 }}>最近运行</Title>
      <Card size="small" style={{ marginBottom: 24 }}>
        <RecentRunsTable runs={scheduleRuns} loading={runsLoading} onRowClick={(id) => navigate(`/apify/actors/runs/${id}`)} />
      </Card>

      {/* 输入参数 */}
      <InputParamsSection actions={schedule.actions} />
    </PageWrap>
  );
}

// ── Styled components ──
const PageWrap = styled.div`padding:24px;`;
const StatValue = styled.div`font-size:24px;font-weight:600;`;
const InputParamPre = styled.pre`
  background:#f5f5f5;border:1px solid #e6e8ea;
  border-radius:8px;padding:16px;
  font-family:'IBM Plex Mono',monospace;font-size:12px;
  overflow:auto;margin:0;
`;
const CronTag = styled(Tag)`font-family:monospace;`;
const AlertMargin = styled(Alert)`margin-top:16px;`;
