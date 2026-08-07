'use client';

/**
 * 解析任务编辑器（多解析规则集共享组件）
 *
 * 每个任务卡片：名称 / id（已建禁用）/ 启用开关 / 描述 / URL 正则过滤 /
 * 菜单分类前缀过滤 / 规则 JSON 文本框（与旧 parseRules 结构一致）。
 * 变更即回调 onChange(tasks, errors)；JSON 校验错误就地展示并阻止保存。
 */

import { Button, Card, Col, Input, Row, Select, Space, Switch, Tag, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import type { ParseTask } from '@/types';

const { Text } = Typography;

interface Item {
  task: ParseTask;
  rulesText: string;
  error?: string;
}

interface Props {
  tasks: ParseTask[];
  onChange: (tasks: ParseTask[], errors: string[]) => void;
}

const EXAMPLE_RULES = JSON.stringify(
  [
    { urlPattern: 'index|list', type: 'list', itemLinkSelector: 'a[href]' },
    {
      urlPattern: 'detail',
      type: 'fields',
      fields: [
        { name: 'title', selector: '//h1', engine: 'xpath' },
        { name: 'publishTime', selector: '.date', attribute: 'text' },
      ],
    },
  ],
  null,
  2,
);

export default function ParseTasksEditor({ tasks, onChange }: Props) {
  const [items, setItems] = useState<Item[]>(() =>
    tasks.map((task) => ({
      task,
      rulesText: Array.isArray(task.rules) && task.rules.length
        ? JSON.stringify(task.rules, null, 2)
        : '',
    })),
  );

  // 任一任务 JSON 非法 → 阻止保存并提示
  const errors = useMemo(
    () => items.filter((i) => i.error).map((i) => `${i.task.name || i.task.id}: ${i.error}`),
    [items],
  );

  const emit = (next: Item[]) => {
    setItems(next);
    onChange(
      next.map((i) => i.task),
      next.filter((i) => i.error).map((i) => `${i.task.name || i.task.id}: ${i.error}`),
    );
  };

  const patchTask = (idx: number, patch: Partial<ParseTask>) => {
    emit(items.map((i, n) => (n === idx ? { ...i, task: { ...i.task, ...patch } } : i)));
  };

  const patchRulesText = (idx: number, text: string) => {
    let error: string | undefined;
    let rules: unknown[] = [];
    if (text.trim()) {
      try {
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed)) {
          error = '规则必须是 JSON 数组';
        } else {
          rules = parsed;
        }
      } catch {
        error = 'JSON 格式错误';
      }
    }
    emit(items.map((i, n) => (n === idx ? { ...i, rulesText: text, error, task: { ...i.task, rules } } : i)));
  };

  const addTask = () => {
    let n = items.length + 1;
    while (items.some((i) => i.task.id === `task-${n}`)) n++;
    emit([...items, { task: { id: `task-${n}`, name: `解析任务 ${n}`, enabled: true, rules: [] }, rulesText: '' }]);
  };

  const removeTask = (idx: number) => {
    emit(items.filter((_, n) => n !== idx));
  };

  return (
    <div>
      <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
        同一批快照可按多个解析任务分别抽取不同场景的数据，各自写入独立 dataset（
        <Tag>results-&lt;crawlerId&gt;</Tag> 为「default」任务，其他任务为{' '}
        <Tag>results-&lt;crawlerId&gt;-&lt;taskId&gt;</Tag>）。每个任务：按{' '}
        <Tag>urlPattern</Tag>（正则）分流 <Tag>list</Tag> 列表页 / <Tag>fields</Tag> 详情页；
        可选 URL 正则与菜单分类前缀过滤快照范围。解析在快照页按任务手动触发。
      </Text>

      {items.length === 0 && (
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          暂无解析任务 —— 快照只落库不抽取数据。
        </Text>
      )}

      {items.map((item, idx) => (
        <Card
          key={item.task.id}
          size="small"
          title={
            <Space>
              <Tag color="blue">{item.task.id}</Tag>
              <Input
                value={item.task.name}
                onChange={(e) => patchTask(idx, { name: e.target.value })}
                placeholder="任务名称（如：通知公告）"
                style={{ width: 180 }}
              />
              <Switch
                checked={item.task.enabled !== false}
                checkedChildren="启用"
                unCheckedChildren="停用"
                onChange={(checked) => patchTask(idx, { enabled: checked })}
              />
            </Space>
          }
          extra={
            <Button
              type="text"
              danger
              size="small"
              icon={<DeleteOutlined />}
              disabled={item.task.id === 'default'}
              onClick={() => removeTask(idx)}
            >
              删除
            </Button>
          }
          style={{ marginBottom: 12 }}
        >
          <Row gutter={12}>
            <Col span={6}>
              <Text type="secondary" style={{ fontSize: 12 }}>任务 ID</Text>
              <Input
                value={item.task.id}
                disabled
                placeholder="task-1"
                size="small"
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ fontSize: 12 }}>URL 正则过滤（可选）</Text>
              <Input
                value={item.task.urlPattern ?? ''}
                onChange={(e) => patchTask(idx, { urlPattern: e.target.value || undefined })}
                placeholder="detail"
                size="small"
              />
            </Col>
            <Col span={12}>
              <Text type="secondary" style={{ fontSize: 12 }}>菜单分类前缀过滤（可选）</Text>
              <Select
                mode="tags"
                value={item.task.categoryPatterns ?? []}
                onChange={(v: string[]) => patchTask(idx, { categoryPatterns: v })}
                placeholder="如：工程建设/招标公告"
                size="small"
                style={{ width: '100%' }}
              />
            </Col>
            <Col span={24} style={{ marginTop: 8 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>描述（可选）</Text>
              <Input
                value={item.task.description ?? ''}
                onChange={(e) => patchTask(idx, { description: e.target.value || undefined })}
                placeholder="该场景需要的数据说明"
                size="small"
              />
            </Col>
            <Col span={24} style={{ marginTop: 8 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>解析规则（JSON 数组）</Text>
              <Input.TextArea
                rows={8}
                value={item.rulesText}
                onChange={(e) => patchRulesText(idx, e.target.value)}
                placeholder={EXAMPLE_RULES}
                status={item.error ? 'error' : undefined}
                style={{ fontFamily: 'monospace', fontSize: 12 }}
              />
              {item.error && (
                <Text type="danger" style={{ fontSize: 12 }}>{item.error}</Text>
              )}
            </Col>
          </Row>
        </Card>
      ))}

      <Button type="dashed" icon={<PlusOutlined />} onClick={addTask} block>
        新增解析任务
      </Button>
      {errors.length > 0 && (
        <Text type="danger" style={{ display: 'block', marginTop: 8 }}>
          以下任务规则 JSON 无效，请修正后保存：{errors.join('；')}
        </Text>
      )}
    </div>
  );
}
