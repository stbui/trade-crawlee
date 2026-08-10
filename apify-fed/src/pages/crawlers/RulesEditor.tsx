'use client';

/**
 * 解析规则编辑器（独立 CRUD）
 *
 * 一个任务下可配置多条规则，每条规则：
 * - urlPattern（URL 正则，空 = 兜底规则，必须放最后）
 * - type：list（列表页提详情链接）/ fields（字段抽取）/ spa-fallback（SPA 兜底）
 * - list → 详情链接选择器
 * - fields → 字段列表（name/selector/engine/attribute/type，独立增删）
 *
 * 变更即回调 onChange(rules)，JSON 序列化由父组件负责。
 */

import { Button, Card, Col, Input, Row, Select, Space, Tag, Typography } from 'antd';
import { DeleteOutlined, DownOutlined, PlusOutlined, UpOutlined } from '@ant-design/icons';

const { Text } = Typography;

export interface RuleField {
  name: string;
  selector: string;
  engine?: 'css' | 'xpath';
  attribute?: string;
  type?: string;
  defaultValue?: unknown;
}

export interface ParseRule {
  urlPattern: string;
  type: 'list' | 'fields' | 'spa-fallback';
  /** list 类型：链接阶段（分类链接 / 正文链接），默认 detail（正文链接） */
  stage?: 'category' | 'detail';
  itemLinkSelector?: string;
  fields?: RuleField[];
  spaFields?: RuleField[];
  /** 规则级启停（列表页管理用） */
  enabled?: boolean;
}

interface Props {
  rules: ParseRule[];
  onChange: (rules: ParseRule[]) => void;
}

const FIELD_TYPES = ['auto', 'string', 'number', 'boolean', 'date'];
const ENGINES = ['css', 'xpath'];

/** 规则类型说明 */
const TYPE_DESC: Record<string, string> = {
  list: '链接筛选：提取链接入队，下次采集跟进',
  fields: '内容解析：按字段选择器抽取最终数据',
  'spa-fallback': 'SPA 页面兜底：仅落元数据，不抽取字段',
};

/** 链接阶段说明 */
const STAGE_DESC: Record<string, string> = {
  category: '分类链接：从首页/导航页提取通往分类页的链接',
  detail: '正文链接：从分类页提取通往正文/详情页的链接',
};

export default function RulesEditor({ rules, onChange }: Props) {
  const emit = (next: ParseRule[]) => onChange(next);

  const patch = (idx: number, p: Partial<ParseRule>) => {
    emit(rules.map((r, i) => (i === idx ? { ...r, ...p } : r)));
  };

  const addRule = () => {
    emit([...rules, { urlPattern: '', type: 'fields', fields: [] }]);
  };

  const removeRule = (idx: number) => {
    emit(rules.filter((_, i) => i !== idx));
  };

  const move = (idx: number, dir: -1 | 1) => {
    const next = [...rules];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    emit(next);
  };

  // ---- 字段 CRUD（fields 类型） ----
  const patchField = (ruleIdx: number, fIdx: number, p: Partial<RuleField>) => {
    const fields = (rules[ruleIdx].fields || []).map((f, i) => (i === fIdx ? { ...f, ...p } : f));
    patch(ruleIdx, { fields });
  };
  const addField = (ruleIdx: number) => {
    const fields = [...(rules[ruleIdx].fields || []), { name: '', selector: '', engine: 'css' as const, attribute: 'text', type: 'auto' }];
    patch(ruleIdx, { fields });
  };
  const removeField = (ruleIdx: number, fIdx: number) => {
    const fields = (rules[ruleIdx].fields || []).filter((_, i) => i !== fIdx);
    patch(ruleIdx, { fields });
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <Text type="secondary" style={{ fontSize: 12 }}>
          采集链路：整站采集 → 分类链接（首页/导航页提取分类链接）→ 正文链接（分类页提取正文链接）→
          内容解析（最终数据）。多条规则按 urlPattern 正则依次匹配，兜底规则留空放最后。
        </Text>
        <Button size="small" icon={<PlusOutlined />} onClick={addRule}>
          添加规则
        </Button>
      </div>

      {rules.length === 0 && (
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          暂无规则 —— 该任务不抽取任何数据。
        </Text>
      )}

      {rules.map((rule, idx) => (
        <Card
          key={idx}
          size="small"
          title={
            <Space size={8}>
              <Tag color="green">规则 {idx + 1}</Tag>
              <Select
                size="small"
                value={rule.type}
                style={{ width: 110 }}
                onChange={(v) => patch(idx, { type: v, ...(v === 'list' ? { stage: rule.stage || 'detail' } : { stage: undefined }) })}
                options={[
                  { value: 'fields', label: '内容解析' },
                  { value: 'list', label: '链接筛选' },
                  { value: 'spa-fallback', label: 'SPA 兜底' },
                ]}
              />
              {rule.type === 'list' && (
                <Select
                  size="small"
                  value={rule.stage || 'detail'}
                  style={{ width: 110 }}
                  onChange={(v) => patch(idx, { stage: v })}
                  options={[
                    { value: 'category', label: '分类链接' },
                    { value: 'detail', label: '正文链接' },
                  ]}
                />
              )}
            </Space>
          }
          extra={
            <Space size={2}>
              <Button type="text" size="small" icon={<UpOutlined />} disabled={idx === 0} onClick={() => move(idx, -1)} />
              <Button type="text" size="small" icon={<DownOutlined />} disabled={idx === rules.length - 1} onClick={() => move(idx, 1)} />
              <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => removeRule(idx)} />
            </Space>
          }
          style={{ marginBottom: 10 }}
        >
          <Row gutter={12}>
            <Col span={12}>
              <Text type="secondary" style={{ fontSize: 12 }}>URL 匹配正则（空 = 兜底，放最后）</Text>
              <Input
                size="small"
                value={rule.urlPattern}
                onChange={(e) => patch(idx, { urlPattern: e.target.value })}
                placeholder="如: detail|/show/（不填为兜底规则）"
                className="font-mono"
              />
            </Col>
            {rule.type === 'list' && (
              <Col span={12}>
                <Text type="secondary" style={{ fontSize: 12 }}>链接选择器（a 元素，取 href）</Text>
                <Input
                  size="small"
                  value={rule.itemLinkSelector || ''}
                  onChange={(e) => patch(idx, { itemLinkSelector: e.target.value })}
                  placeholder="如: a[href*='/show/']"
                  className="font-mono"
                />
              </Col>
            )}
          </Row>
          <Text type="secondary" style={{ display: 'block', fontSize: 12, marginTop: 4 }}>
            {TYPE_DESC[rule.type]}
            {rule.type === 'list' && ` — ${STAGE_DESC[rule.stage || 'detail']}`}
          </Text>

          {/* 字段列表（fields 类型；spa-fallback 仅落元数据，不抽字段，无字段编辑器） */}
          {rule.type === 'fields' && (
            <div style={{ marginTop: 8 }}>
              {(rule.fields || []).map((f, fIdx) => (
                <div key={fIdx}>
                  <Row gutter={8} align="middle" style={{ marginBottom: 6 }}>
                    <Col span={4}>
                      <Input
                        size="small"
                        value={f.name}
                        onChange={(e) => patchField(idx, fIdx, { name: e.target.value })}
                        placeholder="字段名"
                      />
                    </Col>
                    <Col span={11}>
                      <Input
                        size="small"
                        value={f.selector}
                        onChange={(e) => patchField(idx, fIdx, { selector: e.target.value })}
                        placeholder="选择器（CSS / XPath）"
                        className="font-mono"
                      />
                    </Col>
                    <Col span={3}>
                      <Select
                        size="small"
                        value={f.engine || 'css'}
                        style={{ width: '100%' }}
                        onChange={(v) => patchField(idx, fIdx, { engine: v })}
                        options={ENGINES.map((e) => ({ value: e, label: e.toUpperCase() }))}
                      />
                    </Col>
                    <Col span={2}>
                      <Select
                        size="small"
                        value={f.attribute || 'text'}
                        style={{ width: '100%' }}
                        onChange={(v) => patchField(idx, fIdx, { attribute: v })}
                        options={['text', 'href', 'src'].map((a) => ({ value: a, label: a }))}
                      />
                    </Col>
                    <Col span={2}>
                      <Select
                        size="small"
                        value={f.type || 'auto'}
                        style={{ width: '100%' }}
                        onChange={(v) => patchField(idx, fIdx, { type: v })}
                        options={FIELD_TYPES.map((t) => ({ value: t, label: t }))}
                      />
                    </Col>
                    <Col span={2}>
                      <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => removeField(idx, fIdx)} />
                    </Col>
                  </Row>
                  {/* 默认值：选具体类型后才需要（auto 无类型语义，隐藏保持行紧凑） */}
                  {f.type && f.type !== 'auto' && (
                    <Row gutter={8} style={{ marginBottom: 6 }}>
                      <Col span={24}>
                        <Input
                          size="small"
                          value={f.defaultValue === undefined || f.defaultValue === null ? '' : String(f.defaultValue)}
                          onChange={(e) => patchField(idx, fIdx, { defaultValue: e.target.value || undefined })}
                          placeholder="默认值（解析为空时回退，可选）"
                        />
                      </Col>
                    </Row>
                  )}
                </div>
              ))}
              <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => addField(idx)}>
                添加字段
              </Button>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
