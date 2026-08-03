'use client';

/**
 * TasksPage — 已保存任务列表页（薄壳）
 * 数据请求/筛选/工具栏/新建/操作全部内聚在 table.tsx 的 TasksTable，本文件只负责页面骨架。
 */

import { Button, Space } from 'antd';

import { Page } from '@/components';

import { TasksTable } from './list';

export default function TasksPage() {
  return (
    <Page
      title="已保存任务"
      description="任务是已保存的执行器配置，可重复使用、定时执行或共享给团队成员。"
      actions={(
        <Space>
          <Button>API</Button>
        </Space>
      )}
    >
      <TasksTable />
    </Page>
  );
}
