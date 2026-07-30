'use client';

/**
 * Apify Schedule 创建页
 * 职责单一：仅处理表单初始化 + 提交 POST，表单 UI 复用共享组件
 */

import { ArrowLeftOutlined } from '@ant-design/icons';
import { App, Form, Input, Button, Card, Typography, Space, Flex, Switch, Alert } from 'antd';
import { useState, useCallback } from 'react';
import { Cron } from 'react-js-cron';
import { useNavigate } from 'react-router';

import 'react-js-cron/dist/styles.css';
import type { ScheduleAction } from '@/types';

import {
  useScheduleActions, CronPresetsBar, ScheduleOptionsFields, ScheduleActionsCard,
} from './form-common';

const { TextArea } = Input;
const { Text, Title } = Typography;

export default function ScheduleNewPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [cronValue, setCronValue] = useState('0 8 * * *');
  const { actions, addAction, removeAction, updateAction } = useScheduleActions();

  const handleSubmit = useCallback(async () => {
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
      if (validActions.length === 0) {
        message.error('请至少添加一个完整的执行动作（Actor 或 Task）');
        setSubmitting(false);
        return;
      }

      const r = await fetch('/api/schedules', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name, description: values.description || '',
          cronExpression: cronValue, timezone: values.timezone || 'Asia/Shanghai',
          isEnabled: values.isEnabled !== false, isExclusive: values.isExclusive || false,
          actions: validActions,
        }),
      });
      const j = await r.json();
      if (j.error_code === 0) { message.success('定时任务创建成功'); navigate(`/apify/schedules/${j.data.id}`); }
      else message.error(j.msg || '创建失败');
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error('提交异常，请重试');
    } finally { setSubmitting(false); }
  }, [form, cronValue, actions, navigate, message]);

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
      <div style={{ marginBottom: 24 }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/schedules')}>返回</Button>
        </Space>
        <Title level={3} style={{ margin: '12px 0 0' }}>新建定时任务</Title>
        <Text type="secondary">配置 cron 表达式和关联的执行动作，定时自动运行。</Text>
      </div>

      <Form
        form={form}
        layout="vertical"
        initialValues={{ timezone: 'Asia/Shanghai', isEnabled: true, isExclusive: false }}
      >
        {/* 基本信息 */}
        <Card title="基本信息" size="small" style={{ marginBottom: 16 }}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入定时任务名称' }, { min: 3, max: 63, message: '名称 3-63 个字符' }]}>
            <Input placeholder="例如：每日数据采集" maxLength={63} />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <TextArea placeholder="可选：描述这个定时任务的用途" rows={2} maxLength={500} />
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

        {/* 启用开关 */}
        <Card size="small" style={{ marginBottom: 16 }}>
          <Form.Item name="isEnabled" label="创建后启用" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Card>

        {/* 提示 */}
        <Alert
          type="info" showIcon
          message="创建后可通过详情页查看运行记录和统计。你随时可以暂停或修改此定时任务。"
          style={{ marginBottom: 16 }}
        />

        <Flex justify="flex-end" gap={8}>
          <Button onClick={() => navigate('/apify/schedules')}>取消</Button>
          <Button type="primary" loading={submitting} onClick={handleSubmit}>创建定时任务</Button>
        </Flex>
      </Form>
    </div>
  );
}
