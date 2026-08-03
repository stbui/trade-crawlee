/**
 * DevelopmentPage — 我的执行器列表页（薄壳）
 * 数据请求/筛选/批量操作/表格全部内聚在 list.tsx 的 DevelopmentTable，本文件只负责页面骨架。
 */

import { Page } from '@/components';

import { DevelopmentTable } from './list';

export default function DevelopmentPage() {
  return (
    <Page
      bordered
      title="我的执行器"
      description="执行器是网页抓取和自动化工具。"
    >
      <DevelopmentTable />
    </Page>
  );
}
