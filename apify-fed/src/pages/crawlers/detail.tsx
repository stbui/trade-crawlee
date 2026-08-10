'use client';

/**
 * CrawlerDetailPage — 爬虫详情容器
 *
 * Tabs：整站配置 / 快照 / 解析 / 运行记录 / 存储；运行按钮语义化四模式。
 */

import { App, Button, Dropdown, Empty, Flex, Space, Tabs, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, CaretRightOutlined, DownOutlined, GlobalOutlined } from '@ant-design/icons';
import type { TabsProps } from 'antd';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router';
import PageLoader from '@/components/page-loader';
import { apiFetch } from '@/lib/api-client';
import { api } from "@/utils/resource";
import type { Crawler } from '@/types';

const { Text, Title } = Typography;

const TABS = [
  { path: 'config', label: '整站配置' },
  { path: 'snapshots', label: '快照' },
  { path: 'parse-tasks', label: '解析' },
  { path: 'attachments', label: '附件' },
  { path: 'quality', label: '质检' },
  { path: 'runs', label: '运行记录' },
  { path: 'storage', label: '存储' },
];

/** 运行模式（与后端 input.mode 对齐） */
const RUN_MODES = [
  { key: 'incremental', label: '增量采集+解析', desc: '抓取到期 URL，解析 pending 快照' },
  { key: 'full', label: '全量重置重采', desc: '重置 frontier 后全量重新抓取' },
  { key: 'crawl', label: '仅采集', desc: '只抓取快照，不执行解析' },
  { key: 'parse', label: '仅解析（改版重放）', desc: '不采集，重放历史快照解析' },
];

export default function CrawlerDetailPage() {
  const { message, modal } = App.useApp();
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [crawler, setCrawler] = useState<Crawler | null>(null);
  const [running, setRunning] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    if (!crawlerId) return;
    try {
      const data = await apiFetch<Crawler>(api.crawler(crawlerId));
      setCrawler(data);
      setLoadFailed(false);
    } catch (err) {
      setLoadFailed(true);
      if ((err as { statusCode?: number })?.statusCode !== 404) {
        message.error('爬虫详情加载失败');
      }
    }
  }, [crawlerId, message]);

  // pathname 依赖：切 tab 时重新拉详情（config 保存后切走即刷新头部名称）
  useEffect(() => {
    load();
  }, [load, pathname]);

  const currentTab = TABS.find((t) => pathname.endsWith(`/${t.path}`))?.path || 'config';

  const runCrawler = async (mode: string) => {
    if (!crawlerId || running) return;
    const confirmFull = () => {
      if (mode !== 'full') return Promise.resolve(true);
      return new Promise<boolean>((resolve) => {
        modal.confirm({
          title: '全量重置重采',
          content: '将重置 URL 队列后全量重新抓取整个站点，可能产生大量请求，确定继续？',
          okText: '继续',
          okButtonProps: { danger: true },
          cancelText: '取消',
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      });
    };
    if (!(await confirmFull())) return;
    setRunning(true);
    try {
      const data = await apiFetch<{ id: string }>(api.crawlerRuns(crawlerId), {
        method: 'POST',
        body: JSON.stringify({ input: { mode } }),
      });
      const label = RUN_MODES.find((m) => m.key === mode)?.label || mode;
      message.success(`已触发「${label}」，runId: ${data.id.slice(0, 8)}…`);
      navigate(`/apify/crawlers/${crawlerId}/runs`);
    } catch { /* apiFetch 已统一提示 */ } finally {
      setRunning(false);
    }
  };

  const tabItems: TabsProps['items'] = TABS.map((t) => ({ key: t.path, label: t.label }));

  // 爬虫不存在/加载失败：不渲染 tabs，展示兜底
  if (loadFailed) {
    return (
      <div style={{ padding: 100, textAlign: 'center' }}>
        <Empty description="爬虫不存在或加载失败">
          <Button type="primary" onClick={load}>重试</Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/apify/crawlers')}>返回列表</Button>
        </Empty>
      </div>
    );
  }

  return (
    <>
      {/* 头部信息区 */}
      <div className="p-7">
        <Flex align="center" gap={8} className="mb-2">
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/crawlers')} title="返回列表" />
          <GlobalOutlined style={{ fontSize: 20 }} />
          <Title level={3} className="m-0 flex-1 font-[650]">
            {crawler?.name || crawlerId}
          </Title>
          <Tag color="geekblue">整站采集</Tag>
          <Space>
            <Dropdown
              menu={{
                items: RUN_MODES.map((m) => ({ key: m.key, disabled: running, label: <>{m.label}<Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{m.desc}</Text></> })),
                onClick: ({ key }) => runCrawler(key),
              }}
              trigger={['click']}
            >
              <Button type="primary" icon={<CaretRightOutlined />} loading={running}>
                运行 <DownOutlined />
              </Button>
            </Dropdown>
          </Space>
        </Flex>
        <Text type="secondary" className="block mt-2">
          {crawler?.description || '整站采集爬虫'}
        </Text>
      </div>

      {/* 标签栏 */}
      <div className="border-y border-line bg-bg-muted px-4">
        <Tabs
          activeKey={currentTab}
          onChange={(key) => navigate(`/apify/crawlers/${crawlerId}/${key}`)}
          items={tabItems}
          tabBarStyle={{ margin: 0 }}
          size="small"
        />
      </div>

      {/* 子路由内容区 */}
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </>
  );
}
