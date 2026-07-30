'use client';

/** Apify Proxy 页 — 用量 / 分组 / HTTP 设置 */

import { LinkOutlined, LeftOutlined, RightOutlined, DownOutlined } from '@ant-design/icons';
import { Button, Typography, Empty, DatePicker, Segmented, Card, Space } from 'antd';
import { useState, Suspense } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import {
  THEME, StrokeIcon, ICONS,
  PageHeader, PageHeaderMain, PageHeaderTopRow,
  PageHeaderHeading, PageHeaderDesc,
} from '@/components';
import PageLoader from '@/components/page-loader';
import { useList } from '@refinedev/core';
import type { Proxy } from '@/types';

import { Page, DateRow, VariantRow, ContentArea } from './styled';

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

  return (
    <>
      {/* 日期选择 */}
      <DateRow>
        <DatePicker.RangePicker
          style={{ height: 34 }}
          value={[
            /* 2026-07-01 */ null,
            /* 2026-07-31 */ null,
          ] as any}
          suffixIcon={<DownOutlined />}
        />
        <Button icon={<LeftOutlined />} disabled />
        <Button icon={<RightOutlined />} disabled />
      </DateRow>

      {/* 每日用量 */}
      <Title level={4} style={{ margin: '0 0 0.4rem' }}>每日用量</Title>
      <VariantRow>
        {VARIANTS.map(v => (
          <Card
            key={v.key}
            hoverable
            size="small"
            style={{
              flex: 1, textAlign: 'center', cursor: 'pointer',
              borderColor: variant === v.key ? THEME.primary : undefined,
              borderWidth: variant === v.key ? 2 : 1,
            }}
            onClick={() => setVariant(v.key)}
          >
            <Space direction="vertical" size={8} align="center">
              {v.icon}
              <Text style={{ fontSize: '1.2rem', fontWeight: 500 }}>{v.label}</Text>
              <Text strong style={{ fontSize: '2rem' }}>
                {proxies.length > 0 ? proxies.length : '–'}
              </Text>
            </Space>
          </Card>
        ))}
      </VariantRow>

      {/* 空状态 */}
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          variant === 'datacenter' ? '暂无数据中心代理用量' :
            variant === 'residential' ? '暂无住宅代理用量' :
              '暂无 SERP 代理用量'
        }
        style={{ margin: '1.6rem 0' }}
      >
        <Typography.Link href="#">了解更多 Apify 代理</Typography.Link>
      </Empty>

      {/* 已访问域名 */}
      <Title level={4} style={{ marginTop: '2.4rem', marginBottom: '0.4rem' }}>已访问域名</Title>
      <Text type="secondary" style={{ display: 'block', marginBottom: '1.6rem' }}>
        显示所选时间段内通过 Apify 代理访问的主机域名。
      </Text>
      <Segmented
        value={subTab}
        onChange={v => setSubTab(v as string)}
        options={VARIANTS.map(v => ({ label: v.label, value: v.key }))}
        style={{ marginBottom: '1.2rem' }}
      />
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="暂无数据中心代理用量"
        style={{ margin: '1.6rem 0' }}
      >
        <Typography.Link href="#">了解更多 Apify 代理</Typography.Link>
      </Empty>

      {/* 代理分组 */}
      <Title level={4} style={{ marginTop: '2.4rem', marginBottom: '0.4rem' }}>代理分组</Title>
      <Text type="secondary" style={{ display: 'block', marginBottom: '1.6rem' }}>
        所选时间段内使用的 Apify 代理分组列表。
      </Text>
      <Segmented
        value={subTab}
        onChange={v => setSubTab(v as string)}
        options={VARIANTS.map(v => ({ label: v.label, value: v.key }))}
        style={{ marginBottom: '1.2rem' }}
      />
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="暂无数据中心代理用量"
        style={{ margin: '1.6rem 0' }}
      >
        <Typography.Link href="#">了解更多 Apify 代理</Typography.Link>
      </Empty>
    </>
  );
}

export default function ProxyPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const matchedTab = pathname.endsWith('/groups') ? 'groups' : pathname.endsWith('/http-settings') ? 'http-settings' : 'usage';

  const handleTabChange = (key: string) => {
    navigate(`/apify/proxy/${key === 'usage' ? '' : key}`, { replace: true });
  };

  return (
    <Page>
      <PageHeader>
        <PageHeaderMain>
          <PageHeaderTopRow>
            <PageHeaderHeading>代理</PageHeaderHeading>
            <Button type="text" icon={<LinkOutlined />}>
              使用说明
            </Button>
          </PageHeaderTopRow>
          <PageHeaderDesc>
            通过 Apify 代理匿名采集数据，自动轮换 IP 地址，兼容执行器和 HTTP 代理。
            <a href="#"> 了解更多代理信息</a>
          </PageHeaderDesc>
        </PageHeaderMain>
      </PageHeader>

      {/* Segmented 标签导航 */}
      <div style={{
        padding: '0.914rem 1.6rem',
        borderTop: `1px solid ${THEME.sep}`,
        borderBottom: `1px solid ${THEME.sep}`,
        background: THEME.bgMuted,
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

      {/* 内容区 */}
      <ContentArea>
        {matchedTab === 'usage' ? (
          <UsageContent />
        ) : (
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        )}
      </ContentArea>
    </Page>
  );
}
