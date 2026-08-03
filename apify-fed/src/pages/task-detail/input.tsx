'use client';

/**
 * TaskInputPage — 任务详情·输入子页
 *
 * 展示/编辑保存任务时固定的输入参数（task.input），保存后作为任务运行的默认输入。
 */

import { useOne, useUpdate } from '@refinedev/core';
import { App, Button, Input, Typography, Card, Space, Flex } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router';

import PageLoader from '@/components/page-loader';
import type { Task } from '@/types';

const { Text } = Typography;

export default function TaskInputPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const { message } = App.useApp();
  const { query: q, result: task } = useOne<Task>({
    resource: 'tasks',
    id: taskId ?? '',
    queryOptions: { enabled: !!taskId },
  });
  const { mutateAsync: updateTask } = useUpdate();

  const [json, setJson] = useState('');
  const [saving, setSaving] = useState(false);

  // task 首次加载后同步到编辑器（依赖 task?.id：避免编辑中被后续 refetch 覆盖）
  useEffect(() => {
    if (task?.id) setJson(JSON.stringify(task.input ?? {}, null, 2));
  }, [task?.id]);

  const handleSave = useCallback(async () => {
    try {
      const input = JSON.parse(json || '{}');
      setSaving(true);
      await updateTask({ resource: 'tasks', id: taskId!, values: { input } });
      message.success('输入已保存');
    } catch (err: any) {
      if (err instanceof SyntaxError) {
        message.error('JSON 格式不正确');
      } else {
        message.error(err?.message || '保存失败');
      }
    } finally {
      setSaving(false);
    }
  }, [json, taskId, updateTask, message]);

  if (q?.isLoading) return <PageLoader />;

  return (
    <Card variant="outlined">
      <Space orientation="vertical" size="middle" className="w-full">
        <Flex justify="space-between" align="center">
          <Text type="secondary" className="text-sm">
            保存任务时的固定输入参数，运行任务时作为默认输入；留空对象表示不传输入。
          </Text>
          <Button type="primary" onClick={handleSave} loading={saving} disabled={!task}>
            保存输入
          </Button>
        </Flex>
        <Input.TextArea
          value={json}
          onChange={e => setJson(e.target.value)}
          rows={14}
          className="font-mono text-[13px]"
          placeholder={'{\n  "startPage": 1\n}'}
        />
      </Space>
    </Card>
  );
}
