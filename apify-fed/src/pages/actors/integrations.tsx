'use client';

import { EllipsisOutlined } from '@ant-design/icons';
import { App, Switch, Dropdown, Modal, Input, Select, Button, Table, Form } from 'antd';
import type { MenuProps, TableProps } from 'antd';
import { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { ContentContainer, StatusChip, TableSkeleton } from '@/components';
import { CARD_WRAP } from '@/components/lib/styles';
import PageLoader from '@/components/page-loader';
import { useList } from '@refinedev/core';
import type { Webhook, Schedule } from '@/types';

/** 事件类型对应的 UI 配色 + 标签（含旧事件名兜底，兼容历史数据） */
const EVENT_META: Record<string, { label: string; bg: string; color: string }> = {
  'RUN.FINISHED': { label: '运行完成', bg: '#e6f4ff', color: '#246dff' },
  'RUN.SUCCEEDED': { label: '成功', bg: '#e6ffed', color: '#22b455' },
  'RUN.FAILED': { label: '失败', bg: '#fff0f0', color: '#e03c31' },
  actor_run_succeeded: { label: '成功', bg: '#e6ffed', color: '#22b455' },
  actor_run_failed: { label: '失败', bg: '#fff0f0',  color: '#e03c31'  },
  actor_run_aborted: { label: '已中止', bg: '#fffbe6',    color: '#d48806'    },
  actor_run_timed_out: { label: '超时', bg: '#fff0f0',  color: '#e03c31'  },
  actor_run_started: { label: '已启动', bg: '#e6f4ff',   color: '#246dff'   },
};

/** 创建 Webhook 可选的事件选项（与后端 DTO 对齐） */
const EVENT_OPTIONS = [
  { value: 'RUN.FINISHED', label: '运行完成时' },
  { value: 'RUN.SUCCEEDED', label: '运行成功时' },
  { value: 'RUN.FAILED', label: '运行失败时' },
];

export default function ActorIntegrationsPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const { query: qw, result: rw } = useList({ resource: 'webhooks', pagination: { mode: 'off' } });
  const { query: qs, result: rs } = useList({ resource: 'schedules', pagination: { mode: 'off' } });
  const webhooks = (rw?.data ?? []) as any[];
  const lh = qw?.isLoading ?? false;
  const rh = qw?.refetch ?? (() => {});
  const schedules = (rs?.data ?? []) as any[];
  const ls = qs?.isLoading ?? false;
  const refreshSchedules = qs?.refetch ?? (() => {});

  const [whModal, setWhModal] = useState<{ open: boolean; edit?: Webhook }>({ open: false });
  const [whName, setWhName] = useState('Actor 集成');
  const [whUrl, setWhUrl] = useState('');
  const [whEvent, setWhEvent] = useState('RUN.FINISHED');
  const [whMethod, setWhMethod] = useState('POST');
  const [whSaving, setWhSaving] = useState(false);

  const openCreateModal = () => { setWhName('Actor 集成'); setWhUrl(''); setWhEvent('RUN.FINISHED'); setWhMethod('POST'); setWhModal({ open: true }); };
  const openEditModal = (wh: Webhook) => { setWhName(wh.name || 'Actor 集成'); setWhUrl(wh.requestUrl || ''); setWhEvent(wh.eventTypes?.[0] || 'RUN.FINISHED'); setWhMethod('POST'); setWhModal({ open: true, edit: wh }); };

  const handleWhSave = async () => {
    if (!whUrl.trim()) { message.warning('请输入 URL'); return; }
    setWhSaving(true);
    try {
      const body = { name: whName.trim() || 'Actor 集成', actorId, eventTypes: [whEvent], requestUrl: whUrl.trim() };
      if (whModal.edit) {
        const r = await fetch(`/v2/webhooks/${whModal.edit.id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const j = await r.json();
        if (j && j.data !== undefined) { message.success('已更新'); } else { message.error(j.msg || '更新失败'); }
      } else {
        const r = await fetch('/v2/webhooks', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const j = await r.json();
        if (j && j.data !== undefined) { message.success('已创建'); } else { message.error(j.msg || '创建失败'); }
      }
      setWhModal({ open: false }); rh();
    } catch { message.error('请求失败'); }
    finally { setWhSaving(false); }
  };

  const filteredWebhooks = useMemo(() =>
    (webhooks as Webhook[] || []).filter(w => w.actorId === actorId), [webhooks, actorId]);
  const filteredSchedules = useMemo(() =>
    (schedules as Schedule[] || []).filter(s => s.actorId === actorId), [schedules, actorId]);

  if (lh || ls) return <TableSkeleton />;

  /** Webhook 行内操作菜单 */
  const webhookMenu = (wh: Webhook): MenuProps['items'] => [
    { key: 'edit', label: '编辑 Webhook' },
    { key: 'test', label: '发送测试事件' },
    { type: 'divider' },
    { key: 'delete', label: <span style={{ color: '#e03c31' }}>删除</span>, danger: true },
  ];

  const handleWebhookAction = (key: string, wh: Webhook) => {
    if (key === 'edit') {
      openEditModal(wh);
    } else if (key === 'test') {
      fetch(`/v2/webhooks/${wh.id}/test`, { method: 'POST' })
        .then(r => r.json())
        .then(j => j && j.data !== undefined ? message.success('已发送测试事件') : message.error(j?.error?.message || '失败'))
        .catch(() => message.error('请求失败'));
    } else if (key === 'delete') {
      fetch(`/v2/webhooks/${wh.id}`, { method: 'DELETE' })
        .then(r => r.json())
        .then(j => { if (j && j.data !== undefined) { message.success('已删除'); rh(); } else message.error(j.msg || '失败'); })
        .catch(() => message.error('请求失败'));
    }
  };

  /** Schedule 行内操作 */
  const handleScheduleAction = (key: string, sch: Schedule) => {
    if (key === 'run-now') {
      fetch(`/v2/schedules/${sch.id}/run-now`, { method: 'POST' })
        .then(r => r.json())
        .then(j => j && j.data !== undefined ? message.success('已触发运行') : message.error(j?.error?.message || '失败'))
        .catch(() => message.error('请求失败'));
    } else if (key === 'edit') {
      navigate(`/apify/schedules/${sch.id}`);
    } else if (key === 'delete') {
      fetch(`/v2/schedules/${sch.id}`, { method: 'DELETE' })
        .then(r => r.json())
        .then(j => { if (j && j.data !== undefined) { message.success('已删除'); refreshSchedules(); } else message.error(j.msg || '失败'); })
        .catch(() => message.error('请求失败'));
    }
  };

  const scheduleMenu = (sch: Schedule): MenuProps['items'] => [
    { key: 'run-now', label: '立即运行' },
    { key: 'edit', label: '编辑定时' },
    { type: 'divider' },
    { key: 'delete', label: <span style={{ color: '#e03c31' }}>删除</span>, danger: true },
  ];

  /** Webhook 表格列定义 */
  const webhookColumns: TableProps<Webhook>['columns'] = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      width: 180,
      render: (name: string, wh: Webhook) => <span className="font-medium">{name || wh.id?.slice(0, 16) || 'webhook'}</span>,
    },
    {
      title: '触发方式',
      dataIndex: 'eventTypes',
      key: 'eventTypes',
      width: 120,
      render: (eventTypes: string[]) => {
        const eventType = Array.isArray(eventTypes) ? eventTypes[0] : eventTypes;
        const meta = EVENT_META[eventType] || EVENT_META['RUN.FINISHED'];
        return <StatusChip label={meta.label} bg={meta.bg} color={meta.color} />;
      },
    },
    {
      title: 'URL',
      dataIndex: 'requestUrl',
      key: 'requestUrl',
      render: (url: string) => <div title={url} className="max-w-[360px] overflow-hidden text-ellipsis whitespace-nowrap font-mono text-sm text-primary">{url}</div>,
    },
    {
      title: '方法',
      dataIndex: 'requestMethod',
      key: 'requestMethod',
      width: 80,
      render: (method: string) => <span style={{ color: '#999' }}>{method || 'POST'}</span>,
    },
    {
      title: '上次调用',
      dataIndex: 'lastCalledAt',
      key: 'lastCalledAt',
      width: 160,
      render: (val: string) => (
        <span style={{ color: '#999' }}>
          {val ? new Date(val).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : '—'}
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'isEnabled',
      key: 'isEnabled',
      width: 80,
      render: (isEnabled: boolean, wh: Webhook) => (
        <Switch size="small" defaultChecked={isEnabled}
          onChange={checked => {
            fetch(`/v2/webhooks/${wh.id}`, {
              method: 'PUT', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ isEnabled: checked }),
            }).then(r => r.json()).then(j => {
              if (j && j.data !== undefined) message.success(checked ? '已启用' : '已禁用');
              else message.error('更新失败');
            });
          }} />
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      align: 'right',
      render: (_, wh: Webhook) => (
        <Dropdown menu={{ items: webhookMenu(wh), onClick: ({ key }) => handleWebhookAction(key, wh) }} trigger={['click']}>
          <Button type="text" icon={<EllipsisOutlined />} />
        </Dropdown>
      ),
    },
  ];

  /** Schedule 表格列定义 */
  const scheduleColumns: TableProps<Schedule>['columns'] = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, sch: Schedule) => (
        <span style={{ fontWeight: 500, color: '#246dff', cursor: 'pointer' }}
          onClick={() => navigate(`/apify/schedules/${sch.id}`)}>
          {name || `Schedule ${sch.id?.slice(0, 8)}`}
        </span>
      ),
    },
    {
      title: '定时',
      dataIndex: 'cron',
      key: 'cron',
      render: (cron: string) => (
        <span className="font-mono text-xs">{cron || '—'}</span>
      ),
    },
    {
      title: '时区',
      dataIndex: 'timezone',
      key: 'timezone',
      width: 100,
      render: (tz: string) => <span style={{ color: '#999' }}>{tz || 'UTC'}</span>,
    },
    {
      title: '上次运行',
      dataIndex: 'lastRunAt',
      key: 'lastRunAt',
      width: 160,
      render: (val: string) => (
        <span style={{ color: '#999' }}>
          {val ? new Date(val).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : '—'}
        </span>
      ),
    },
    {
      title: '下次运行',
      dataIndex: 'nextRunAt',
      key: 'nextRunAt',
      width: 160,
      render: (val: string) => (
        <span style={{ color: '#999' }}>
          {val ? new Date(val).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : '—'}
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 80,
      render: (enabled: boolean) => (
        <StatusChip label={
          enabled ? 'Active' : 'Paused'} tone={enabled ? 'success' : 'pending'} />
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      align: 'right',
      render: (_, sch: Schedule) => (
        <Dropdown menu={{ items: scheduleMenu(sch), onClick: ({ key }) => handleScheduleAction(key, sch) }} trigger={['click']}>
          <Button type="text" icon={<EllipsisOutlined />} />
        </Dropdown>
      ),
    },
  ];

  return (
    <ContentContainer>
      {/* ===== Webhooks ===== */}
      <div className="mx-0 my-6 flex items-center justify-between text-lg font-semibold text-body first:mt-0">
        <span>Webhooks ({filteredWebhooks.length})</span>
        <Button type="primary" onClick={openCreateModal}>+ Add webhook</Button>
      </div>

      <div className={CARD_WRAP}>
        <Table<Webhook>
          rowKey="id"
          columns={webhookColumns}
          dataSource={filteredWebhooks}
          pagination={false}
          locale={{ emptyText: '未配置 Webhook' }}
          scroll={{ x: 'max-content' }}
        />
      </div>

      {/* ===== Schedules ===== */}
      <div className="mx-0 my-6 flex items-center justify-between text-lg font-semibold text-body first:mt-0">
        <span>Schedules ({filteredSchedules.length})</span>
        <Button type="primary" onClick={() => navigate(`/apify/schedules/new?actorId=${actorId}`)}>
          + Add schedule
        </Button>
      </div>

      <div className={CARD_WRAP}>
        <Table<Schedule>
          rowKey="id"
          columns={scheduleColumns}
          dataSource={filteredSchedules}
          pagination={false}
          locale={{ emptyText: '未配置定时任务' }}
          scroll={{ x: 'max-content' }}
        />
      </div>

      {/* Webhook 创建/编辑弹窗 */}
      <Modal
        title={whModal.edit ? '编辑 Webhook' : '添加 Webhook'}
        open={whModal.open}
        onCancel={() => setWhModal({ open: false })}
        onOk={handleWhSave}
        confirmLoading={whSaving}
        okText="保存" cancelText="取消"
      >
        <Form layout="vertical" className="pt-2">
          <Form.Item label="名称">
            <Input value={whName} onChange={e => setWhName(e.target.value)} placeholder="Actor 集成" />
          </Form.Item>
          <Form.Item label="目标 URL">
            <Input value={whUrl} onChange={e => setWhUrl(e.target.value)} placeholder="https://example.com/webhook" />
          </Form.Item>
          <Form.Item label="触发事件">
            <Select value={whEvent} onChange={setWhEvent} options={EVENT_OPTIONS} />
          </Form.Item>
          <Form.Item label="HTTP 方法">
            <Select value={whMethod} onChange={setWhMethod}
              options={[
                { value: 'POST', label: 'POST' },
                { value: 'PUT', label: 'PUT' },
                { value: 'GET', label: 'GET' },
              ]} />
          </Form.Item>
        </Form>
      </Modal>
    </ContentContainer>
  );
}
