/**
 * Schedule 表单共享组件和 Hook
 *
 * 消除 schedule-edit 与 schedule-new 之间的代码重复。
 * 常量 / 类型 / Hook / 子组件统一归口。
 */

import { PlusOutlined, DeleteOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Form, Input, Button, Card, Typography, Space, Tag, Select, Switch, Tooltip } from 'antd';
import { useState, useCallback } from 'react';

const { TextArea } = Input;
const { Text } = Typography;

// ─── 常量 ───

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Shanghai', label: '中国标准时间 (UTC+8)' },
  { value: 'Asia/Hong_Kong', label: '香港时间 (UTC+8)' },
  { value: 'Asia/Tokyo', label: '日本标准时间 (UTC+9)' },
  { value: 'America/New_York', label: '美国东部时间 (UTC-5)' },
  { value: 'America/Chicago', label: '美国中部时间 (UTC-6)' },
  { value: 'America/Los_Angeles', label: '美国太平洋时间 (UTC-8)' },
  { value: 'Europe/London', label: '格林威治标准时间 (UTC+0)' },
  { value: 'Europe/Berlin', label: '欧洲中部时间 (UTC+1)' },
  { value: 'UTC', label: '协调世界时 (UTC+0)' },
];

export const CRON_PRESETS = [
  { label: '每小时', value: '0 * * * *' },
  { label: '每天 0 点', value: '0 0 * * *' },
  { label: '每天 8 点', value: '0 8 * * *' },
  { label: '每周一 0 点', value: '0 0 * * 1' },
  { label: '每月 1 号 0 点', value: '0 0 1 * *' },
  { label: '工作日每小时', value: '0 * * * 1-5' },
];

// ─── 工具函数 ───

export function explainCron(cron: string): string {
  if (!cron) return '';
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return cron;
  const [m, h, dom, , dow] = parts;
  const desc: string[] = [];
  if (m === '*') desc.push('每分钟');
  else if (m.startsWith('*/')) desc.push(`每 ${m.slice(2)} 分钟`);
  else desc.push(`第 ${m} 分钟`);
  if (h === '*') desc.push('每小时');
  else if (h.startsWith('*/')) desc.push(`每 ${h.slice(2)} 小时`);
  else desc.push(`${h} 点`);
  if (dom === '*' && dow === '*') desc.push('每天');
  else if (dow !== '*') desc.push(`周${dow}`);
  else if (dom !== '*') desc.push(`${dom} 号`);
  return desc.join('，') || cron;
}

// ─── 类型 ───

export interface ActionFormItem {
  key: string
  type: 'RUN_ACTOR' | 'RUN_ACTOR_TASK'
  actorId?: string
  actorTaskId?: string
  input?: string
}

// ─── Hook：执行动作管理 ───

export function useScheduleActions(initial?: ActionFormItem[]) {
  const [actions, setActions] = useState<ActionFormItem[]>(
    initial ?? [{ key: crypto.randomUUID?.() || Date.now().toString(), type: 'RUN_ACTOR', input: '{}' }],
  );

  const maxActions = 10;

  const addAction = useCallback(() => {
    setActions(prev => {
      if (prev.length >= maxActions) return prev;
      return [...prev, { key: crypto.randomUUID?.() || Date.now().toString(), type: 'RUN_ACTOR', input: '{}' }];
    });
  }, []);

  const removeAction = useCallback((key: string) => {
    setActions(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter(a => a.key !== key);
    });
  }, []);

  const updateAction = useCallback((key: string, field: string, value: string) => {
    setActions(prev => prev.map(a => (a.key === key ? { ...a, [field]: value } : a)));
  }, []);

  return { actions, setActions, addAction, removeAction, updateAction, maxActions };
}

// ─── 组件：Cron 预设栏 ───

export function CronPresetsBar({
  cronValue,
  onChange,
}: {
  cronValue: string
  onChange: (v: string) => void
}) {
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <div>
        <Text type="secondary" style={{ fontSize: 13 }}>
          当前：<Tag style={{ fontFamily: 'monospace' }}>{cronValue}</Tag>
          {explainCron(cronValue) && ` → ${explainCron(cronValue)}`}
        </Text>
      </div>
      <div>
        <Text type="secondary" style={{ fontSize: 12, marginRight: 8 }}>预设：</Text>
        <Space size={4} wrap>
          {CRON_PRESETS.map(p => (
            <Button
              key={p.value}
              size="small"
              type={cronValue === p.value ? 'primary' : 'default'}
              onClick={() => onChange(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </Space>
      </div>
    </Space>
  );
}

// ─── 组件：时区 + 排他模式 ───

export function ScheduleOptionsFields() {
  return (
    <>
      <Form.Item name="timezone" label="时区">
        <Select
          showSearch
          options={TIMEZONE_OPTIONS}
          placeholder="选择时区"
          optionFilterProp="label"
        />
      </Form.Item>

      <Form.Item
        name="isExclusive"
        label={
          <Space>
            <span>排他模式</span>
            <Tooltip title="启用后，若前次运行尚未完成则跳过本次触发，防止任务堆积">
              <InfoCircleOutlined style={{ color: '#999' }} />
            </Tooltip>
          </Space>
        }
        valuePropName="checked"
      >
        <Switch />
      </Form.Item>
    </>
  );
}

// ─── 组件：执行动作列表 ───

export function ScheduleActionsCard({
  actions,
  addAction,
  removeAction,
  updateAction,
  maxActions,
  message,
}: {
  actions: ActionFormItem[]
  addAction: () => void
  removeAction: (key: string) => void
  updateAction: (key: string, field: string, value: string) => void
  maxActions: number
  message: { warning: (msg: string) => void }
}) {
  const handleAdd = () => {
    if (actions.length >= maxActions) {
      message.warning(`最多添加 ${maxActions} 个执行动作`);
      return;
    }
    addAction();
  };

  const handleRemove = (key: string) => {
    if (actions.length <= 1) {
      message.warning('至少保留一个执行动作');
      return;
    }
    removeAction(key);
  };

  return (
    <Card
      title={
        <Space>
          <span>执行动作</span>
          <Tag>最多 {maxActions} 个</Tag>
        </Space>
      }
      size="small"
      style={{ marginBottom: 16 }}
      extra={
        <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={handleAdd}>
          添加动作
        </Button>
      }
    >
      {actions.map((action, index) => (
        <Card
          key={action.key}
          size="small"
          type="inner"
          style={{ marginBottom: 12 }}
          title={
            <Space>
              <Text strong>动作 {index + 1}</Text>
              <Select
                size="small"
                value={action.type}
                onChange={v => updateAction(action.key, 'type', v)}
                style={{ width: 130 }}
                options={[
                  { value: 'RUN_ACTOR', label: '运行 Actor' },
                  { value: 'RUN_ACTOR_TASK', label: '运行 Task' },
                ]}
              />
            </Space>
          }
          extra={
            <Button
              type="text" size="small" danger
              icon={<DeleteOutlined />}
              onClick={() => handleRemove(action.key)}
            />
          }
        >
          {action.type === 'RUN_ACTOR' ? (
            <Form.Item
              label="Actor ID" required
              validateTrigger="onBlur"
              rules={[{ required: action.type === 'RUN_ACTOR', message: '请输入 Actor ID' }]}
            >
              <Input
                placeholder="输入 Actor ID"
                value={action.actorId || ''}
                onChange={e => updateAction(action.key, 'actorId', e.target.value)}
              />
            </Form.Item>
          ) : (
            <Form.Item
              label="Task ID" required
              rules={[{ required: action.type === 'RUN_ACTOR_TASK', message: '请输入 Task ID' }]}
            >
              <Input
                placeholder="输入 Task ID"
                value={action.actorTaskId || ''}
                onChange={e => updateAction(action.key, 'actorTaskId', e.target.value)}
              />
            </Form.Item>
          )}
          <Form.Item label="输入参数（JSON，可选）">
            <TextArea
              rows={3}
              placeholder='{"startUrl": "https://..."}'
              value={action.input || '{}'}
              onChange={e => updateAction(action.key, 'input', e.target.value)}
              style={{ fontFamily: 'monospace', fontSize: 12 }}
            />
          </Form.Item>
        </Card>
      ))}
    </Card>
  );
}
