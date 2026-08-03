'use client';

/**
 * IntegrationsPage — Webhook 集成列表页（薄壳）
 * 数据请求/筛选/创建编辑弹窗/操作全部内聚在 list.tsx 的 IntegrationsTable，本文件只负责页面骨架。
 */

import { Page } from '@/components';

import { IntegrationsTable } from './list';

export default function IntegrationsPage() {
  return (
    <Page
      title="集成"
      description="管理 Webhook 和外部服务集成，将执行器连接到 Slack、企业微信等通知渠道。"
    >
      <IntegrationsTable />
    </Page>
  );
}
