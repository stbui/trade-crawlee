'use client';

/**
 * 政务平台 — 场景模板库
 *
 * GET /v2/gov/templates 列出五大场景模板（含标准字段/分类码表），入口跳建站向导。
 */

import { App, Button, Card, Col, Empty, Row, Space, Spin, Tag, Typography } from 'antd';
import { PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { apiFetch } from '@/lib/api-client';
import { api } from '@/utils/resource';
import type { GovTemplateItem } from './type';

const { Text, Title } = Typography;

const FIELD_TYPE_LABEL: Record<string, string> = {
  string: '文本',
  number: '数字',
  date: '日期',
  array: '数组',
  object: '对象',
};

export default function GovTemplatesPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<GovTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ items: GovTemplateItem[] }>(api.govTemplates);
      setTemplates(data.items ?? []);
    } catch { /* apiFetch 已统一提示 */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="p-7">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <Title level={3} className="m-0 font-[650]">政务数据采集平台</Title>
          <Text type="secondary">五大政务场景模板，选场景 + 填域名，几分钟完成建站</Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/gov/wizard')}>
          新建站点
        </Button>
      </div>

      <Spin spinning={loading}>
        {!templates.length && !loading ? (
          <Empty description="暂无模板" />
        ) : (
          <Row gutter={[16, 16]}>
            {templates.map((tpl) => (
              <Col key={tpl.id} xs={24} sm={12} xl={8}>
                <Card
                  className="h-full"
                  hoverable
                  onClick={() => navigate('/apify/gov/wizard')}
                  title={
                    <Space>
                      <ThunderboltOutlined style={{ color: '#faad14' }} />
                      {tpl.name}
                      <Tag color="blue" style={{ fontSize: 11 }}>场景模板</Tag>
                    </Space>
                  }
                >
                  <Text type="secondary" className="block mb-3" style={{ minHeight: 40 }}>
                    {tpl.description}
                  </Text>
                  <div className="mb-2">
                    <Text strong style={{ fontSize: 12 }}>标准字段（{tpl.fields.length + 8} 含公共字段）</Text>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {tpl.fields.map((f) => (
                        <Tag key={f.name} color={f.required ? 'geekblue' : 'default'}>
                          {f.label}
                          {f.required ? ' *' : ''}
                          <span className="ml-1 text-gray-400 text-xs">{FIELD_TYPE_LABEL[f.type] ?? f.type}</span>
                        </Tag>
                      ))}
                    </div>
                  </div>
                  <div className="mb-2">
                    <Text strong style={{ fontSize: 12 }}>统一分类</Text>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {tpl.categories.map((c) => (
                        <Tag key={c.code}>{c.label}</Tag>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-4 mt-3 pt-3 border-t border-gray-100 dark:border-gray-700">
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      解析任务：{tpl.config.suggestedTasks.length} 个预置
                    </Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      附件规则：{tpl.config.attachmentRules.length} 条
                    </Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      质检阈值：预置
                    </Text>
                  </div>
                </Card>
              </Col>
            ))}
          </Row>
        )}
      </Spin>
    </div>
  );
}
