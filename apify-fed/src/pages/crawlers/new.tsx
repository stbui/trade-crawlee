'use client';

/**
 * 新建爬虫页 — POST /v2/crawlers，成功后跳转详情配置页。
 */

import { App, Button, Card, Col, Form, Input, InputNumber, Row, Space, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, MinusCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { authHeaders } from '@/lib/api-client';

const { Text, Title } = Typography;

export default function NewCrawlerPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const handleCreate = useCallback(async () => {
    const v = await form.validateFields().catch(() => null);
    if (!v) return;
    const clean = (arr: string[]) => (arr || []).map((s: string) => s.trim()).filter(Boolean);
    const startUrls = clean(v.startUrls);
    if (!startUrls.length) {
      message.error('至少填写一个起始 URL');
      return;
    }
    setSaving(true);
    try {
      const r = await fetch('/v2/crawlers', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          name: (v.name || '').trim(),
          description: (v.description || '').trim(),
          startUrls,
          allowedDomains: clean(v.allowedDomains),
          respectRobots: true,
          perHostDelayMs: v.perHostDelayMs ?? 800,
          maxConcurrency: v.maxConcurrency ?? 5,
          maxPagesPerRun: v.maxPagesPerRun ?? 20000,
          refreshIntervalDays: v.refreshIntervalDays ?? 7,
          timeoutSec: v.timeoutSec ?? 3600,
        }),
      });
      const j = await r.json();
      if (j?.data?.id) {
        message.success('爬虫已创建，请完善配置');
        navigate(`/apify/crawlers/${j.data.id}/config`);
      } else {
        message.error(j?.error?.message || '创建失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setSaving(false);
    }
  }, [form, message, navigate]);

  return (
    <div className="p-7">
      <div className="mb-4 flex items-center gap-2">
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/crawlers')} />
        <Title level={3} className="m-0 font-[650]">新建爬虫</Title>
      </div>

      <Card size="small" title={<Space><Tag color="geekblue">整站采集</Tag>基本信息</Space>} style={{ maxWidth: 760 }}>
        <Form form={form} layout="vertical" initialValues={{ perHostDelayMs: 800, maxConcurrency: 5, maxPagesPerRun: 20000, refreshIntervalDays: 7, timeoutSec: 3600 }}>
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item name="name" label="名称" rules={[{ required: true, message: '必填' }]}>
                <Input placeholder="例如：武汉财政公告采集" />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="description" label="描述">
                <Input placeholder="可选" />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.List name="startUrls">
                {(fields, { add, remove }) => (
                  <>
                    <Form.Item label="起始 URL" required style={{ marginBottom: 8 }}>
                      {fields.map((f, idx) => (
                        <Space key={f.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                          <Form.Item name={f.name} noStyle rules={[{ required: true, message: '必填' }]}>
                            <Input placeholder="https://example.com/" style={{ width: 560 }} />
                          </Form.Item>
                          {idx === 0 ? (
                            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} />
                          ) : (
                            <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(f.name)} />
                          )}
                        </Space>
                      ))}
                    </Form.Item>
                  </>
                )}
              </Form.List>
            </Col>
            <Col span={24}>
              <Form.List name="allowedDomains">
                {(fields, { add, remove }) => (
                  <>
                    <Form.Item label="域名白名单" tooltip="为空时默认继承起始 URL 域名" style={{ marginBottom: 8 }}>
                      {fields.map((f, idx) => (
                        <Space key={f.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                          <Form.Item name={f.name} noStyle>
                            <Input placeholder="example.com" style={{ width: 560 }} />
                          </Form.Item>
                          {idx === 0 ? (
                            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} />
                          ) : (
                            <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(f.name)} />
                          )}
                        </Space>
                      ))}
                    </Form.Item>
                  </>
                )}
              </Form.List>
            </Col>
            <Col span={8}>
              <Form.Item name="perHostDelayMs" label="每主机请求间隔 (ms)">
                <InputNumber min={0} max={60000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="maxConcurrency" label="全局并发数">
                <InputNumber min={1} max={50} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="maxPagesPerRun" label="单次运行页面上限">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Text type="secondary">
            创建后可在详情页继续配置抓取策略、快照保留与离线解析规则（parseRules）。
          </Text>
          <div style={{ marginTop: 16 }}>
            <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleCreate}>
              创建爬虫
            </Button>
          </div>
        </Form>
      </Card>
    </div>
  );
}
