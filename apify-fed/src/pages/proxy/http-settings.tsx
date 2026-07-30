'use client';

/** Apify Proxy HTTP 设置页 */

import { SaveOutlined } from '@ant-design/icons';
import { Card, Input, Button, Switch, Typography, Descriptions, message } from 'antd';
import { useState } from 'react';

const { Title } = Typography;

export default function ProxyHTTPSettingsPage() {
  const [proxyUrl, setProxyUrl] = useState('http://auto:password@proxy.apify.com:8000');
  const [customHeaders, setCustomHeaders] = useState('{"X-Custom-Header": "value"}');

  const handleSave = () => {
    message.success('设置已保存');
  };

  return (
    <div style={{ maxWidth: 700, paddingTop: '2.4rem' }}>

      {/* HTTP 代理配置 */}
      <Title level={4} style={{ marginBottom: '1.2rem' }}>HTTP 代理配置</Title>
      <Card style={{ marginBottom: '2.4rem' }}>
        <Descriptions column={1} size="middle" labelStyle={{ color: '#999' }}>
          <Descriptions.Item label="代理主机">proxy.apify.com</Descriptions.Item>
          <Descriptions.Item label="代理端口">8000</Descriptions.Item>
          <Descriptions.Item label="用户名">
            <code>auto</code>
          </Descriptions.Item>
          <Descriptions.Item label="密码">
            <code>••••••••••••</code>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {/* 代理设置 */}
      <Title level={4} style={{ marginBottom: '1.2rem' }}>代理设置</Title>
      <Card style={{ marginBottom: '2.4rem' }}>
        <Descriptions column={1} size="middle" labelStyle={{ color: '#999' }}>
          <Descriptions.Item label="Auto-rotate IP"><Switch defaultChecked /></Descriptions.Item>
          <Descriptions.Item label="会话持久化"><Switch /></Descriptions.Item>
          <Descriptions.Item label="最大超时">30s</Descriptions.Item>
          <Descriptions.Item label="失败重试"><Switch defaultChecked /></Descriptions.Item>
        </Descriptions>
      </Card>

      {/* 自定义配置 */}
      <Title level={4} style={{ marginBottom: '1.2rem' }}>自定义配置</Title>
      <Card style={{ marginBottom: '2.4rem' }}>
        <div style={{ marginBottom: '1.2rem' }}>
          <div style={{ marginBottom: '0.4rem', color: '#999' }}>代理 URL 模板</div>
          <Input value={proxyUrl} onChange={e => setProxyUrl(e.target.value)} />
        </div>
        <div style={{ marginBottom: '1.2rem' }}>
          <div style={{ marginBottom: '0.4rem', color: '#999' }}>自定义 Headers (JSON)</div>
          <Input value={customHeaders} onChange={e => setCustomHeaders(e.target.value)} />
        </div>
        <Button type="primary" icon={<SaveOutlined />} onClick={handleSave}>
          保存设置
        </Button>
      </Card>
    </div>
  );
}
