'use client';

/**
 * Site 模式配置面板（整站采集 — 模块 A 爬虫）
 *
 * 仅当 Actor 的 httpTemplate.mode === 'site' 时渲染；
 * 配置保存走 /v2/acts/:id PUT httpTemplate（后端 acts 端点已支持透传）。
 * 不替换现有四模式表单，不影响既有页面行为。
 */

import { App, Button, Card, Col, Divider, Form, Input, InputNumber, Row, Select, Space, Switch, Tag, Typography } from 'antd';
import { PlusOutlined, MinusCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { useCallback, useState } from 'react';
import { authHeaders } from '@/lib/api-client';
import type { Actor } from '@/types';

const { Text } = Typography;

interface PropsType {
  actor: Actor;
  onSaved?: () => void;
}

/** 默认站点配置（与后端 site-config.ts createDefaultSiteConfig 对齐） */
const DEFAULT_SITE = {
  startUrls: [] as string[],
  allowedDomains: [] as string[],
  respectRobots: true,
  sitemapUrl: null as string | null,
  perHostDelayMs: 800,
  maxConcurrency: 5,
  maxPagesPerRun: 20000,
  refreshIntervalDays: 7,
  timeoutSec: 3600,
  retry: { maxRetries: 3, statusCodes: [429, 500, 502, 503] as number[] },
  snapshot: { keepVersionsPerUrl: 3, maxAgeDays: 180, storeHeaders: true },
  browser: null,
  proxyUrls: [] as string[],
};

export default function SiteConfigPanel({ actor, onSaved }: PropsType) {
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  // parseRules：JSON 文本编辑（模块 B 离线解析规则）
  const [parseRulesText, setParseRulesText] = useState(() => {
    const rules = (actor.httpTemplate as Record<string, any> | null)?.parseRules;
    return rules ? JSON.stringify(rules, null, 2) : '';
  });

  const raw = (actor.httpTemplate as Record<string, any> | null)?.site || {};
  const initial = {
    startUrls: raw.startUrls?.length ? raw.startUrls : [''],
    allowedDomains: raw.allowedDomains?.length ? raw.allowedDomains : [''],
    respectRobots: raw.respectRobots ?? DEFAULT_SITE.respectRobots,
    perHostDelayMs: raw.perHostDelayMs ?? DEFAULT_SITE.perHostDelayMs,
    maxConcurrency: raw.maxConcurrency ?? DEFAULT_SITE.maxConcurrency,
    maxPagesPerRun: raw.maxPagesPerRun ?? DEFAULT_SITE.maxPagesPerRun,
    refreshIntervalDays: raw.refreshIntervalDays ?? DEFAULT_SITE.refreshIntervalDays,
    timeoutSec: raw.timeoutSec ?? DEFAULT_SITE.timeoutSec,
    retryMaxRetries: raw.retry?.maxRetries ?? DEFAULT_SITE.retry.maxRetries,
    keepVersions: raw.snapshot?.keepVersionsPerUrl ?? DEFAULT_SITE.snapshot.keepVersionsPerUrl,
    maxAgeDays: raw.snapshot?.maxAgeDays ?? DEFAULT_SITE.snapshot.maxAgeDays,
  };

  const handleSave = useCallback(async () => {
    if (!actor.id) return;
    const v = await form.validateFields().catch(() => null);
    if (!v) return;
    const clean = (arr: string[]) => (arr || []).map((s) => s.trim()).filter(Boolean);
    const startUrls = clean(v.startUrls);
    if (!startUrls.length) {
      message.error('至少填写一个起始 URL');
      return;
    }
    // parseRules JSON 解析（可选：留空 = 无解析规则，快照只落库不抽取）
    let parseRules: unknown[] = [];
    if (parseRulesText.trim()) {
      try {
        const parsed = JSON.parse(parseRulesText);
        if (!Array.isArray(parsed)) {
          message.error('parseRules 必须是 JSON 数组');
          return;
        }
        parseRules = parsed;
      } catch {
        message.error('parseRules JSON 格式错误');
        return;
      }
    }

    const template: Record<string, unknown> = {
      mode: 'site',
      site: {
        startUrls,
        allowedDomains: clean(v.allowedDomains),
        respectRobots: v.respectRobots,
        perHostDelayMs: v.perHostDelayMs,
        maxConcurrency: v.maxConcurrency,
        maxPagesPerRun: v.maxPagesPerRun,
        refreshIntervalDays: v.refreshIntervalDays,
        timeoutSec: v.timeoutSec,
        retry: { maxRetries: v.retryMaxRetries, statusCodes: [429, 500, 502, 503] },
        snapshot: { keepVersionsPerUrl: v.keepVersions, maxAgeDays: v.maxAgeDays, storeHeaders: true },
        browser: null,
        proxyUrls: [],
      },
    };
    if (parseRules.length) template.parseRules = parseRules;
    setSaving(true);
    try {
      const r = await fetch(`/v2/acts/${actor.id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ httpTemplate: template }),
      });
      const j = await r.json();
      if (j && j.data !== undefined) {
        message.success('站点配置已保存');
        onSaved?.();
      } else {
        message.error(j?.error?.message || '保存失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setSaving(false);
    }
  }, [actor.id, form, message, onSaved]);

  return (
    <div className="overflow-auto p-6">
      <Form form={form} layout="vertical" initialValues={initial} style={{ maxWidth: 760 }}>
        <Card
          size="small"
          title={<Space><Tag color="geekblue">整站采集</Tag>站点配置</Space>}
          style={{ marginBottom: 16 }}
        >
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            从起始 URL 出发遍历目标站点，保存完整 HTML 快照。采集与解析分离：本配置只控制抓取。
          </Text>
          <Row gutter={16}>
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
          </Row>
        </Card>

        <Card size="small" title="抓取策略" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="perHostDelayMs" label="每主机请求间隔 (ms)" tooltip="礼貌性限速">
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
            <Col span={8}>
              <Form.Item name="refreshIntervalDays" label="增量重抓周期 (天)">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="timeoutSec" label="运行超时 (秒)">
                <InputNumber min={60} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="retryMaxRetries" label="重试次数">
                <InputNumber min={0} max={10} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="respectRobots" label="尊重 robots.txt" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <Card size="small" title="快照保留策略" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="keepVersions" label="每 URL 保留版本数">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="maxAgeDays" label="保留期限 (天)">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <Card size="small" title="离线解析规则 (parseRules)" style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
            按 urlPattern（正则）分流：<Tag>list</Tag> 列表页提取详情链接回注采集队列；{' '}
            <Tag>fields</Tag> 详情页字段抽取（CSS / XPath 双引擎）；留空则快照只落库不抽取。
          </Text>
          <Input.TextArea
            rows={10}
            value={parseRulesText}
            onChange={(e) => setParseRulesText(e.target.value)}
            placeholder={JSON.stringify([
              { urlPattern: 'index|list', type: 'list', itemLinkSelector: 'a[href]' },
              { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: '//h1', engine: 'xpath' }] },
            ], null, 2)}
            style={{ fontFamily: 'monospace', fontSize: 12 }}
          />
        </Card>

        <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
          保存站点配置
        </Button>
      </Form>
    </div>
  );
}
