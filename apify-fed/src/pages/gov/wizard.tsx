'use client';

/**
 * 政务平台 — 建站向导（两步）
 *
 * 1) 选场景模板 → 2) 填域名 + 名称 → 实例化建站（POST /v2/gov/templates/:id/instantiate）
 * 成功后跳转爬虫配置页，引导试采微调。
 */

import {
  Alert, App, Button, Card, Col, Form, Input, Row, Space, Spin, Steps, Tag, Typography,
} from 'antd';
import { ArrowLeftOutlined, CheckOutlined, RocketOutlined, SaveOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { apiFetch } from '@/lib/api-client';
import { api } from '@/utils/resource';
import type { GovTemplateItem } from './type';

const { Text, Title } = Typography;

export default function GovWizardPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [templates, setTemplates] = useState<GovTemplateItem[]>([]);
  const [selected, setSelected] = useState<GovTemplateItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ items: GovTemplateItem[] }>(api.govTemplates);
      setTemplates(data.items ?? []);
      // 预选第一个场景（如已在列表页选定可通过 query 传入）
    } catch { /* apiFetch 已统一提示 */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = (tpl: GovTemplateItem) => {
    setSelected(tpl);
    setStep(1);
  };

  const handleSubmit = useCallback(async () => {
    if (!selected) return;
    const v = await form.validateFields().catch(() => null);
    if (!v) return;
    setSaving(true);
    try {
      const data = await apiFetch<{ crawlerId: string }>(api.govInstantiate(selected.id), {
        method: 'POST',
        body: JSON.stringify({
          domain: v.domain.trim(),
          name: (v.name || '').trim(),
          description: (v.description || '').trim(),
        }),
      });
      message.success(`站点已创建：${v.name || selected.name}，建议先跑一次试采再微调解析`);
      navigate(`/apify/crawlers/${data.crawlerId}/config`);
    } catch { /* apiFetch 已统一提示 */ } finally {
      setSaving(false);
    }
  }, [form, message, navigate, selected]);

  const thresholdPreview = useMemo(() => {
    if (!selected) return null;
    const q = selected.config.qualityThresholds;
    return [
      { label: '命中率下限', value: `${Math.round(q.minHitRate * 100)}%` },
      { label: '空值率上限', value: `${Math.round(q.maxEmptyRate * 100)}%` },
      { label: '环比骤降报警', value: `${Math.round(q.completenessDrop * 100)}%` },
    ];
  }, [selected]);

  return (
    <div className="p-7" style={{ maxWidth: 960 }}>
      <div className="mb-4 flex items-center gap-2">
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/gov')} />
        <Title level={3} className="m-0 font-[650]">模板建站</Title>
      </div>

      <Steps
        current={step}
        className="mb-6"
        items={[{ title: '选择场景' }, { title: '填写站点信息' }, { title: '试采微调' }]}
      />

      {step === 0 && (
        <Spin spinning={loading}>
          <Row gutter={[16, 16]}>
            {templates.map((tpl) => (
              <Col key={tpl.id} xs={24} sm={12}>
                <Card
                  hoverable
                  onClick={() => pick(tpl)}
                  title={
                    <Space>
                      <ThunderboltOutlined style={{ color: '#faad14' }} />
                      {tpl.name}
                    </Space>
                  }
                  extra={<Text type="secondary">{tpl.description}</Text>}
                >
                  <div className="flex flex-wrap gap-1 mb-3">
                    {tpl.categories.map((c) => (
                      <Tag key={c.code} color="blue">{c.label}</Tag>
                    ))}
                  </div>
                  <Text type="secondary" style={{ fontSize: 13 }}>预置解析任务、附件采集规则与质检阈值</Text>
                </Card>
              </Col>
            ))}
          </Row>
        </Spin>
      )}

      {step === 1 && selected && (
        <Card
          title={
            <Space>
              <CheckOutlined style={{ color: '#52c41a' }} />
              {selected.name}
              <Tag color="blue">场景模板</Tag>
            </Space>
          }
        >
          <Form form={form} layout="vertical" initialValues={{ domain: '', name: '', description: '' }}>
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="domain"
                  label="站点域名"
                  rules={[{ required: true, whitespace: true, message: '请输入域名' }]}
                  extra="示例：czggzy.czs.gov.cn 或 https://xx.gov.cn/zwgk/"
                >
                  <Input placeholder="czggzy.czs.gov.cn" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="name" label="站点名称" rules={[{ required: true, whitespace: true, message: '请输入名称' }]}>
                  <Input placeholder="例如：郴州公共资源交易中心" />
                </Form.Item>
              </Col>
              <Col span={24}>
                <Form.Item name="description" label="备注">
                  <Input.TextArea rows={2} placeholder="可选" />
                </Form.Item>
              </Col>
            </Row>

            <Alert
              type="info"
              showIcon
              message="建站后将自动预置："
              description={
                <div className="mt-2">
                  <div className="grid grid-cols-3 gap-x-4 gap-y-2">
                    <div>
                      <div className="text-xs text-gray-400">采集参数</div>
                      <div>并发 {selected.config.crawler.maxConcurrency} / 间隔 {selected.config.crawler.perHostDelayMs}ms / 刷新 {selected.config.crawler.refreshIntervalDays}天</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">解析任务</div>
                      <div>{selected.config.suggestedTasks.map((t) => t.name).join('、')}</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">附件规则</div>
                      <div>{selected.config.attachmentRules.length} 条识别规则</div>
                    </div>
                    {(thresholdPreview ?? []).map((t) => (
                      <div key={t.label}>
                        <div className="text-xs text-gray-400">{t.label}</div>
                        <div>{t.value}</div>
                      </div>
                    ))}
                  </div>
                  <Text type="warning" style={{ fontSize: 12 }}>
                    注意：模板选择器面向主流建站系统（TRS/webBuilder 等）。上线前请先「试采」一轮，再到详情页微调解析任务，确保字段命中。
                  </Text>
                </div>
              }
            />

            <div className="mt-4 flex gap-3">
              <Button onClick={() => setStep(0)}>上一步</Button>
              <Button type="primary" icon={<RocketOutlined />} loading={saving} onClick={handleSubmit}>
                创建站点
              </Button>
            </div>
          </Form>
        </Card>
      )}
    </div>
  );
}
