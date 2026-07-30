import { PlusOutlined } from '@ant-design/icons';
import { App, Card, Flex, Typography, Space, Button, Tabs } from 'antd';
import { lazy, Suspense, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router';

import PageLoader from '@/components/page-loader';

const { Title, Paragraph } = Typography;

/* ================================================================
   Tab 懒加载
   ================================================================ */

const DatasetsTab = lazy(() => import('./tabs/datasets-tab'));
const KvStoresTab = lazy(() => import('./tabs/kv-stores-tab'));
const RequestQueuesTab = lazy(() => import('./tabs/request-queues-tab'));

/* ================================================================
   Tab 配置
   ================================================================ */

const TABS = [
  { key: 'datasets', label: '数据集', Component: DatasetsTab },
  { key: 'kv-stores', label: 'Key-value stores', Component: KvStoresTab },
  { key: 'queues', label: '请求队列', Component: RequestQueuesTab },
] as const;

/* ================================================================
   主页面组件
   ================================================================ */

export default function StoragePage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { modal } = App.useApp();

  const activeTab = pathname.endsWith('/kv-stores') ? 'kv-stores'
    : pathname.endsWith('/queues') ? 'queues'
      : 'datasets';

  const handleNew = useCallback(() => {
    modal.info({
      title: '新建存储',
      content: '存储由 Actor 运行自动创建，无需手动新建。查看文档了解存储使用方式。',
      okText: '查看文档',
      onOk: () => window.open('https://docs.apify.com/platform/storage', '_blank'),
    });
  }, [modal]);

  return (
    <Card >
      <Flex justify="space-between" align="center" >
        <Title level={4} style={{ fontWeight: 650 }}>存储</Title>
        <Space>
          <Button icon={<PlusOutlined />} onClick={handleNew}>新建</Button>
          <Button onClick={() => window.open('https://docs.apify.com/api/v2#/reference/datasets', '_blank')}>API</Button>
        </Space>
      </Flex>

      <Paragraph type="secondary" >
        通过 REST API 或 SDK 访问和管理存储。未命名的存储将在 14 天后自动删除。
        <a href="https://docs.apify.com/platform/storage" target="_blank" rel="noopener noreferrer" style={{ color: '#246dff', textDecoration: 'none' }}>了解更多存储信息</a>
      </Paragraph>

      <Tabs
        activeKey={activeTab}
        onChange={(key) => {
          const path = key === 'datasets' ? '/apify/storage' : `/apify/storage/${key}`;
          navigate(path, { replace: true });
        }}
        items={TABS.map(t => ({
          key: t.key,
          label: t.label,
          children: (
            <Suspense fallback={<PageLoader />}>
              <t.Component />
            </Suspense>
          ),
        }))}
      />
    </Card>
  );
}
