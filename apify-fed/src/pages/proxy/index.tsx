'use client';

/** Apify Proxy 页 — 用量 / 分组 / HTTP 设置 */

import { LinkOutlined, LeftOutlined, RightOutlined, DownOutlined } from '@ant-design/icons';
import { Button, Typography, Empty, DatePicker, Segmented, Card, Space } from 'antd';
import { useState, Suspense } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import {
  StrokeIcon, ICONS, Page, useAppThemeColors,
} from '@/components';
import PageLoader from '@/components/page-loader';
import { useList } from '@refinedev/core';
import type { Proxy } from '@/types';


const { Title, Text } = Typography;

const VARIANTS = [
  { key: 'datacenter', label: '数据中心', icon: <StrokeIcon d={ICONS.proxy} /> },
  { key: 'residential', label: '住宅代理', icon: <StrokeIcon d={ICONS.dashboard} /> },
  { key: 'special', label: '专用', icon: <StrokeIcon d={ICONS.star} /> },
];

/** 用量内容子页面 */
function UsageContent() {
  const { result: r } = useList({ resource: 'proxies', pagination: { mode: 'off' } });
  const proxies = (r?.data ?? []) as Proxy[];
  const [variant, setVariant] = useState('datacenter');
  const [subTab, setSubTab] = useState('datacenter');
  const theme = useAppThemeColors();

  return (
    <>
      {/* 日期选择 */}
      <div className="mb-8 flex items-center gap-3">
        <DatePicker.RangePicker
          className="h-[34px]"
          value={[
            /* 2026-07-01 */ null,
            /* 2026-07-31 */ null,
          ] as any}
          suffixIcon={<DownOutlined />}
        />
        <Button icon={<LeftOutlined />} disabled />
        <Button icon={<RightOutlined />} disabled />
      </div>

      {/* 每日用量 */}
      <Title level={4} className="mb-1">每日用量</Title>
      <div className="mb-6 flex gap-4">
        {VARIANTS.map(v => (
          <Card
            key={v.key}
            hoverable
            size="small"
            style={{
              flex: 1, textAlign: 'center', cursor: 'pointer',
              borderColor: variant === v.key ? theme.primary : undefined,
              borderWidth: variant === v.key ? 2 : 1,
            }}
            onClick={() => setVariant(v.key)}
          >
            <Space orientation="vertical" size={8} align="center">
              {v.icon}
              <Text className="text-sm font-medium">{v.label}</Text>
              <Text strong className="text-3xl">
                {proxies.length > 0 ? proxies.length : '–'}
              </Text>
            </Space>
          </Card>
        ))}
      </div>

      {/* 空状态 */}
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          variant === 'datacenter' ? '暂无数据中心代理用量' :
            variant === 'residential' ? '暂无住宅代理用量' :
              '暂无 SERP 代理用量'
        }
        className="my-6"
      >
        <Typography.Link href="#">了解更多 Apify 代理</Typography.Link>
      </Empty>

      {/* 已访问域名 */}
      <Title level={4} className="mt-10 mb-1">已访问域名</Title>
      <Text type="secondary" className="block mb-6">
        显示所选时间段内通过 Apify 代理访问的主机域名。
      </Text>
      <Segmented
        value={subTab}
        onChange={v => setSubTab(v as string)}
        options={VARIANTS.map(v => ({ label: v.label, value: v.key }))}
        className="mb-5"
      />
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="暂无数据中心代理用量"
        className="my-6"
      >
        <Typography.Link href="#">了解更多 Apify 代理</Typography.Link>
      </Empty>

      {/* 代理分组 */}
      <Title level={4} className="mt-10 mb-1">代理分组</Title>
      <Text type="secondary" className="block mb-6">
        所选时间段内使用的 Apify 代理分组列表。
      </Text>
      <Segmented
        value={subTab}
        onChange={v => setSubTab(v as string)}
        options={VARIANTS.map(v => ({ label: v.label, value: v.key }))}
        className="mb-5"
      />
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="暂无数据中心代理用量"
        className="my-6"
      >
        <Typography.Link href="#">了解更多 Apify 代理</Typography.Link>
      </Empty>
    </>
  );
}

export default function ProxyPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const theme = useAppThemeColors();
  const matchedTab = pathname.endsWith('/groups') ? 'groups' : pathname.endsWith('/http-settings') ? 'http-settings' : 'usage';

  const handleTabChange = (key: string) => {
    navigate(`/apify/proxy/${key === 'usage' ? '' : key}`, { replace: true });
  };

  return (
    <Page
      title="代理"
      description={(
        <>
          通过 Apify 代理匿名采集数据，自动轮换 IP 地址，兼容执行器和 HTTP 代理。
          <a href="#" className="text-primary! no-underline! hover:underline!"> 了解更多代理信息</a>
        </>
      )}
      actions={<Button type="text" icon={<LinkOutlined />}>使用说明</Button>}
      nav={(
        <div style={{
          padding: '16px 24px',
          borderTop: `1px solid ${theme.sep}`,
          borderBottom: `1px solid ${theme.sep}`,
          background: theme.bgMuted,
        }}>
          <Segmented
            value={matchedTab}
            onChange={v => handleTabChange(v as string)}
            options={[
              { value: 'usage', label: '用量' },
              { value: 'groups', label: '分组' },
              { value: 'http-settings', label: 'HTTP 设置' },
            ]}
          />
        </div>
      )}
    >
        {matchedTab === 'usage' ? (
          <UsageContent />
        ) : (
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        )}
    </Page>
  );
}
