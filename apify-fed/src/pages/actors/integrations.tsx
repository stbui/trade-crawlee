'use client';

import { EllipsisOutlined } from '@ant-design/icons';
import { App, Switch, Dropdown, Modal, Input, Select, Button, Table, Form } from 'antd';
import type { MenuProps, TableProps } from 'antd';
import { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';
import { useList } from '@refinedev/core';
import type { Webhook, Schedule } from '@/types';

const C = THEME;

const Container = styled.div``;

const SectionTitle = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  font-size: 1.4rem; font-weight: 600; color: ${C.text};
  margin: 1.6rem 0 0.8rem;
  &:first-child { margin-top: 0; }
`;

const TableWrap = styled.div`background: ${C.bg}; border: 1px solid ${C.border}; border-radius: 8px; overflow: hidden;`;

const Tag = styled.span<{ $bg: string; $color: string }>`
  display: inline-flex; padding: 0.2rem 0.6rem; border-radius: 4px;
  font-size: 1.1rem; font-weight: 500; background: ${p => p.$bg}; color: ${p => p.$color};
`;

const UrlEl = styled.div`max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: 'IBM Plex Mono', monospace; font-size: 1.2rem; color: ${C.primary};`;

/** 事件类型对应的 UI 配色 + 标签 */
const EVENT_META: Record<string, { label: string; bg: string; color: string }> = {
  actor_run_succeeded: { label: '成功', bg: C.successBg, color: C.successText },
  actor_run_failed: { label: '失败', bg: C.dangerBg,  color: C.dangerText  },
  actor_run_aborted: { label: '已中止', bg: C.warnBg,    color: C.warnText    },
  actor_run_timed_out: { label: '超时', bg: C.dangerBg,  color: C.dangerText  },
  actor_run_started: { label: '已启动', bg: C.infoBg,   color: C.infoText   },
};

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
  const [whUrl, setWhUrl] = useState('');
  const [whEvent, setWhEvent] = useState('actor_run_succeeded');
  const [whMethod, setWhMethod] = useState('POST');
  const [whSaving, setWhSaving] = useState(false);

  const openCreateModal = () => { setWhUrl(''); setWhEvent('actor_run_succeeded'); setWhMethod('POST'); setWhModal({ open: true }); };
  const openEditModal = (wh: Webhook) => { setWhUrl(wh.url || ''); setWhEvent(wh.event || 'actor_run_succeeded'); setWhMethod(wh.method || 'POST'); setWhModal({ open: true, edit: wh }); };

  const handleWhSave = async () => {
    if (!whUrl.trim()) { message.warning('请输入 URL'); return; }
    setWhSaving(true);
    try {
      const body = { actorId, url: whUrl.trim(), event: whEvent, method: whMethod };
      if (whModal.edit) {
        const r = await fetch(`/api/webhooks/${whModal.edit.id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const j = await r.json();
        if (j.error_code === 0) { message.success('已更新'); } else { message.error(j.msg || '更新失败'); }
      } else {
        const r = await fetch('/api/webhooks', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const j = await r.json();
        if (j.error_code === 0) { message.success('已创建'); } else { message.error(j.msg || '创建失败'); }
      }
      setWhModal({ open: false }); rh();
    } catch { message.error('请求失败'); }
    finally { setWhSaving(false); }
  };

  const filteredWebhooks = useMemo(() =>
    (webhooks as Webhook[] || []).filter(w => w.actorId === actorId), [webhooks, actorId]);
  const filteredSchedules = useMemo(() =>
    (schedules as Schedule[] || []).filter(s => s.actorId === actorId), [schedules, actorId]);

  if (lh || ls) return <PageLoader />;

  /** Webhook 行内操作菜单 */
  const webhookMenu = (wh: Webhook): MenuProps['items'] => [
    { key: 'edit', label: '编辑 Webhook' },
    { key: 'test', label: '发送测试事件' },
    { type: 'divider' },
    { key: 'delete', label: <span style={{ color: C.dangerText }}>删除</span>, danger: true },
  ];

  const handleWebhookAction = (key: string, wh: Webhook) => {
    if (key === 'edit') {
      openEditModal(wh);
    } else if (key === 'test') {
      fetch(`/api/webhooks/${wh.id}/test`, { method: 'POST' })
        .then(r => r.json())
        .then(j => j.error_code === 0 ? message.success('已发送测试事件') : message.error(j.msg || '失败'))
        .catch(() => message.error('请求失败'));
    } else if (key === 'delete') {
      fetch(`/api/webhooks/${wh.id}`, { method: 'DELETE' })
        .then(r => r.json())
        .then(j => { if (j.error_code === 0) { message.success('已删除'); rh(); } else message.error(j.msg || '失败'); })
        .catch(() => message.error('请求失败'));
    }
  };

  /** Schedule 行内操作 */
  const handleScheduleAction = (key: string, sch: Schedule) => {
    if (key === 'run-now') {
      fetch(`/api/schedules/${sch.id}/run-now`, { method: 'POST' })
        .then(r => r.json())
        .then(j => j.error_code === 0 ? message.success('已触发运行') : message.error(j.msg || '失败'))
        .catch(() => message.error('请求失败'));
    } else if (key === 'edit') {
      navigate(`/apify/schedules/${sch.id}`);
    } else if (key === 'delete') {
      fetch(`/api/schedules/${sch.id}`, { method: 'DELETE' })
        .then(r => r.json())
        .then(j => { if (j.error_code === 0) { message.success('已删除'); refreshSchedules(); } else message.error(j.msg || '失败'); })
        .catch(() => message.error('请求失败'));
    }
  };

  const scheduleMenu = (sch: Schedule): MenuProps['items'] => [
    { key: 'run-now', label: '立即运行' },
    { key: 'edit', label: '编辑定时' },
    { type: 'divider' },
    { key: 'delete', label: <span style={{ color: C.dangerText }}>删除</span>, danger: true },
  ];

  /** Webhook 表格列定义 */
  const webhookColumns: TableProps<Webhook>['columns'] = [
    {
      title: '名称',
      dataIndex: 'id',
      key: 'id',
      width: 180,
      render: (id: string) => <span style={{ fontWeight: 500 }}>{id?.slice(0, 16) || 'webhook'}</span>,
    },
    {
      title: '触发方式',
      dataIndex: 'event',
      key: 'event',
      width: 100,
      render: (event: string) => {
        const meta = EVENT_META[event] || EVENT_META.actor_run_succeeded;
        return <Tag $bg={meta.bg} $color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: 'URL',
      dataIndex: 'url',
      key: 'url',
      render: (url: string) => <UrlEl title={url}>{url}</UrlEl>,
    },
    {
      title: '方法',
      dataIndex: 'method',
      key: 'method',
      width: 80,
      render: (method: string) => <span style={{ color: C.textMuted }}>{method || 'POST'}</span>,
    },
    {
      title: '上次调用',
      dataIndex: 'lastCalledAt',
      key: 'lastCalledAt',
      width: 160,
      render: (val: string) => (
        <span style={{ color: C.textMuted }}>
          {val ? new Date(val).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : '—'}
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 80,
      render: (enabled: boolean, wh: Webhook) => (
        <Switch size="small" defaultChecked={enabled}
          onChange={checked => {
            fetch(`/api/webhooks/${wh.id}`, {
              method: 'PUT', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ enabled: checked }),
            }).then(r => r.json()).then(j => {
              if (j.error_code === 0) message.success(checked ? '已启用' : '已禁用');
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
        <span style={{ fontWeight: 500, color: C.primary, cursor: 'pointer' }}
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
        <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '1.2rem' }}>{cron || '—'}</span>
      ),
    },
    {
      title: '时区',
      dataIndex: 'timezone',
      key: 'timezone',
      width: 100,
      render: (tz: string) => <span style={{ color: C.textMuted }}>{tz || 'UTC'}</span>,
    },
    {
      title: '上次运行',
      dataIndex: 'lastRunAt',
      key: 'lastRunAt',
      width: 160,
      render: (val: string) => (
        <span style={{ color: C.textMuted }}>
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
        <span style={{ color: C.textMuted }}>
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
        <Tag $bg={enabled ? C.successBg : C.warnBg} $color={enabled ? C.successText : C.warnText}>
          {enabled ? 'Active' : 'Paused'}
        </Tag>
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
    <Container>
      {/* ===== Webhooks ===== */}
      <SectionTitle>
        <span>Webhooks ({filteredWebhooks.length})</span>
        <Button type="primary" onClick={openCreateModal}>+ Add webhook</Button>
      </SectionTitle>

      <TableWrap>
        <Table<Webhook>
          rowKey="id"
          columns={webhookColumns}
          dataSource={filteredWebhooks}
          pagination={false}
          locale={{ emptyText: '未配置 Webhook' }}
          scroll={{ x: 'max-content' }}
        />
      </TableWrap>

      {/* ===== Schedules ===== */}
      <SectionTitle>
        <span>Schedules ({filteredSchedules.length})</span>
        <Button type="primary" onClick={() => navigate(`/apify/schedules/new?actorId=${actorId}`)}>
          + Add schedule
        </Button>
      </SectionTitle>

      <TableWrap>
        <Table<Schedule>
          rowKey="id"
          columns={scheduleColumns}
          dataSource={filteredSchedules}
          pagination={false}
          locale={{ emptyText: '未配置定时任务' }}
          scroll={{ x: 'max-content' }}
        />
      </TableWrap>

      {/* Webhook 创建/编辑弹窗 */}
      <Modal
        title={whModal.edit ? '编辑 Webhook' : '添加 Webhook'}
        open={whModal.open}
        onCancel={() => setWhModal({ open: false })}
        onOk={handleWhSave}
        confirmLoading={whSaving}
        okText="保存" cancelText="取消"
      >
        <Form layout="vertical" style={{ paddingTop: '0.8rem' }}>
          <Form.Item label="目标 URL">
            <Input value={whUrl} onChange={e => setWhUrl(e.target.value)} placeholder="https://example.com/webhook" />
          </Form.Item>
          <Form.Item label="触发事件">
            <Select value={whEvent} onChange={setWhEvent}
              options={[
                { value: 'actor_run_succeeded', label: '成功' },
                { value: 'actor_run_failed', label: '失败' },
                { value: 'actor_run_aborted', label: '已中止' },
                { value: 'actor_run_timed_out', label: 'TIMED-OUT' },
                { value: 'actor_run_started', label: '已启动' },
              ]} />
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
    </Container>
  );
}
