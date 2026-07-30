'use client';

/**
 * Apify Schedule 编辑页
 * 职责单一：仅处理加载已有数据 + 提交 PUT，表单 UI 复用共享组件
 */

import { ArrowLeftOutlined } from '@ant-design/icons';
import { App, Form, Input, Button, Card, Typography, Space, Flex, Spin, Alert, Switch } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { Cron } from 'react-js-cron';
import { useNavigate, useParams } from 'react-router';

import 'react-js-cron/dist/styles.css';
import type { Schedule, ScheduleAction } from '@/types';

import {
  useScheduleActions, CronPresetsBar, ScheduleOptionsFields, ScheduleActionsCard,
} from './form-common';

const { TextArea } = Input;
const { Text, Title } = Typography;

export default function ScheduleEditPage() {
  const { id: scheduleId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [cronValue, setCronValue] = useState('0 8 * * *');
  const { actions, setActions, addAction, removeAction, updateAction } = useScheduleActions();

  // 加载现有数据
  useEffect(() => {
    if (!scheduleId) return;
    setLoading(true);
    fetch(`/api/schedules/${scheduleId}`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code !== 0 || !j.data) { setNotFound(true); return; }
        const s: Schedule = j.data;
        form.setFieldsValue({
          name: s.name, description: s.description,
          timezone: s.timezone || 'Asia/Shanghai',
          isEnabled: s.isEnabled, isExclusive: s.isExclusive,
        });
        setCronValue(s.cronExpression || '0 8 * * *');
        setActions((s.actions || []).map(a => ({
          key: crypto.randomUUID?.() || Date.now().toString(),
          type: a.type,
          actorId: a.actorId,
          actorTaskId: a.actorTaskId,
          input: JSON.stringify(a.input || {}, null, 2) || '{}',
        })));
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [scheduleId, form, setActions]);

  const handleSubmit = useCallback(async () => {
    if (!scheduleId) return;
    try {
      const values = await form.validateFields();
      setSubmitting(true);

      const actionItems: ScheduleAction[] = actions.map(a => ({
        type: a.type,
        ...(a.type === 'RUN_ACTOR' ? { actorId: a.actorId } : { actorTaskId: a.actorTaskId }),
        input: a.input ? JSON.parse(a.input) : {},
      }));

      const validActions = actionItems.filter(a =>
        (a.type === 'RUN_ACTOR' && a.actorId) || (a.type === 'RUN_ACTOR_TASK' && a.actorTaskId),
      );
      if (validActions.length === 0) { message.error('请至少添加一个完整的执行动作'); setSubmitting(false); return; }

      const r = await fetch(`/api/schedules/${scheduleId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name, description: values.description || '',
          cronExpression: cronValue, timezone: values.timezone || 'Asia/Shanghai',
          isEnabled: values.isEnabled !== false, isExclusive: values.isExclusive || false,
          actions: validActions,
        }),
      });
      const j = await r.json();
      if (j.error_code === 0) { message.success('更新成功'); navigate(`/apify/schedules/${scheduleId}`); }
      else message.error(j.msg || '更新失败');
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error('提交异常，请重试');
    } finally { setSubmitting(false); }
  }, [scheduleId, form, cronValue, actions, navigate, message]);

  /* ── 状态分发 ── */
  if (loading) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }}>
        <Spin size="large" />
        <div style={{ marginTop: 12 }}>加载中...</div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div style={{ padding: 24 }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/schedules')}>返回</Button>
        </Space>
        <Alert type="warning" message="定时任务不存在或已被删除" style={{ marginTop: 16 }} />
      </div>
    );
  }

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
      <div style={{ marginBottom: 24 }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/schedules')}>返回</Button>
        </Space>
        <Title level={3} style={{ margin: '12px 0 0' }}>编辑定时任务</Title>
        <Text type="secondary">修改定时任务的调度配置和执行动作。</Text>
      </div>

      <Form form={form} layout="vertical">
        {/* 基本信息 */}
        <Card title="基本信息" size="small" style={{ marginBottom: 16 }}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入定时任务名称' }, { min: 3, max: 63, message: '名称 3-63 个字符' }]}>
            <Input placeholder="例如：每日数据采集" maxLength={63} />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <TextArea placeholder="可选" rows={2} maxLength={500} />
          </Form.Item>
        </Card>

        {/* 调度时间 */}
        <Card title="调度时间" size="small" style={{ marginBottom: 16 }}>
          <Form.Item label="Cron 表达式" required>
            <Space direction="vertical" style={{ width: '100%' }}>
              <Cron value={cronValue} setValue={setCronValue} clearButton={false} className="antd-cron-picker" />
              <CronPresetsBar cronValue={cronValue} onChange={setCronValue} />
            </Space>
          </Form.Item>
          <ScheduleOptionsFields />
        </Card>

        {/* 执行动作 */}
        <ScheduleActionsCard
          actions={actions}
          addAction={addAction}
          removeAction={removeAction}
          updateAction={updateAction}
          maxActions={10}
          message={message}
        />

        {/* 状态 */}
        <Card size="small" style={{ marginBottom: 16 }}>
          <Form.Item name="isEnabled" label="启用" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Card>

        <Flex justify="flex-end" gap={8}>
          <Button onClick={() => navigate(`/apify/schedules/${scheduleId}`)}>取消</Button>
          <Button type="primary" loading={submitting} onClick={handleSubmit}>保存修改</Button>
        </Flex>
      </Form>
    </div>
  );
}
