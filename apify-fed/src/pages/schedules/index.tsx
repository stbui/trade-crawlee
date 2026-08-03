'use client';

/**
 * SchedulesPage — 定时任务列表页（薄壳）
 * 数据请求/筛选/批量操作/表格全部内聚在 list.tsx 的 SchedulesTable，本文件只负责页面骨架。
 */

import { Page } from '@/components';

import { SchedulesTable } from './list';

export default function SchedulesPage() {
  return (
    <Page
      title="定时任务"
      description="设置定期自动运行，使用 cron 表达式管理数据提取工作流。"
      fullHeight
    >
      <SchedulesTable />
    </Page>
  );
}
