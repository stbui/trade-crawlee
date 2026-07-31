import { PlusOutlined } from '@ant-design/icons';
import { App, Space, Button } from 'antd';
import { lazy, Suspense, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router';

import { Page } from '@/components';
import type { PageTab } from '@/components';
import PageLoader from '@/components/page-loader';

/* ================================================================
   Tab 懒加载
   ================================================================ */

const DatasetsTab = lazy(() => import('./tabs/datasets-tab'));
const KvStoresTab = lazy(() => import('./tabs/kv-stores-tab'));
const RequestQueuesTab = lazy(() => import('./tabs/request-queues-tab'));

/* ================================================================
   Tab 配置
   ================================================================ */

const TABS: PageTab[] = [
  { key: 'datasets', label: '数据集' },
  { key: 'kv-stores', label: 'Key-value stores' },
  { key: 'queues', label: '请求队列' },
];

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
    <Page
      title="存储"
      description={(
        <>
          通过 REST API 或 SDK 访问和管理存储。未命名的存储将在 14 天后自动删除。
          <a href="https://docs.apify.com/platform/storage" target="_blank" rel="noopener noreferrer" className="text-primary! no-underline!">了解更多存储信息</a>
        </>
      )}
      actions={(
        <Space>
          <Button icon={<PlusOutlined />} onClick={handleNew}>新建</Button>
          <Button onClick={() => window.open('https://docs.apify.com/api/v2#/reference/datasets', '_blank')}>API</Button>
        </Space>
      )}
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={(key) => navigate(key === 'datasets' ? '/apify/storage' : `/apify/storage/${key}`, { replace: true })}
    >
      <Suspense fallback={<PageLoader />}>
        {activeTab === 'datasets' ? (
          <DatasetsTab />
        ) : activeTab === 'kv-stores' ? (
          <KvStoresTab />
        ) : (
          <RequestQueuesTab />
        )}
      </Suspense>
    </Page>
  );
}
