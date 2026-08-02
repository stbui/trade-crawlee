'use client';

/**
 * Actor Input/Schema 页 — 零代码可视化 Schema 编辑器 + 运行参数
 *
 * 完整闭环：
 *   可视化配置 Input Schema → 持久化入库
 *   → 运行时自动解析 Schema → antd 表单渲染 → 提交运行携带 input 参数
 */

import { PlusOutlined, DeleteOutlined, ArrowUpOutlined, ArrowDownOutlined, EyeOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useOne } from '@refinedev/core';
import {
  App, Input, Select, Switch, InputNumber, Checkbox, Button, Tabs, Tag,
  Tooltip, DatePicker, Row, Col, Card, Typography, Space, Flex, Empty,
  Divider, Menu, Form,
} from 'antd';
import dayjs from 'dayjs';
import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';

import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

const { Text } = Typography;

/* ── Schema 类型 ── */
const ALL_TYPES = ['string', 'number', 'integer', 'boolean', 'array', 'object'] as const;

interface SchemaField {
  key: string
  title: string
  description: string
  type: (typeof ALL_TYPES)[number]
  default: unknown
  enum?: string[]
  required: boolean
  minLength?: number
  maxLength?: number
  pattern?: string
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
  children?: SchemaField[]
}

interface OutputField {
  key: string
  title: string
  description: string
  template: string
}

const TYPE_ICONS: Record<string, string> = { string: 'Aa', number: '#', integer: 'ℤ', boolean: '☑', array: '[]', object: '{}' };

const TYPE_OPTIONS = [
  { value: 'string', label: 'String' },
  { value: 'number', label: 'Number' },
  { value: 'integer', label: 'Integer' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'array', label: 'Array' },
  { value: 'object', label: 'Object' },
];

/* ── Schema ↔ Fields 双向转换 ── */
function schemaToFields(schema: Record<string, unknown> | null | undefined): SchemaField[] {
  if (!schema || !schema.properties) return [];
  const props = schema.properties as Record<string, Record<string, unknown>>;
  const required = (schema.required as string[]) || [];
  return Object.entries(props).map(([key, def]) => {
    const f: SchemaField = {
      key,
      title: (def.title as string) || key,
      description: (def.description as string) || '',
      type: (def.type as SchemaField['type']) || 'string',
      default: def.default,
      enum: def.enum as string[] | undefined,
      required: required.includes(key),
      minLength: def.minLength as number | undefined,
      maxLength: def.maxLength as number | undefined,
      pattern: def.pattern as string | undefined,
      minimum: def.minimum as number | undefined,
      maximum: def.maximum as number | undefined,
      minItems: def.minItems as number | undefined,
      maxItems: def.maxItems as number | undefined,
    };
    if (f.type === 'object' && def.properties && typeof def.properties === 'object') {
      f.children = schemaToFields({ type: 'object', properties: def.properties });
    }
    return f;
  });
}

function fieldsToSchema(fields: SchemaField[]): Record<string, unknown> {
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];
  for (const f of fields) {
    const prop: Record<string, unknown> = { type: f.type, title: f.title, description: f.description };
    if (f.default !== undefined && f.default !== '') prop.default = f.default;
    if (f.enum && f.enum.length > 0) prop.enum = f.enum;
    if (f.required) required.push(f.key);
    if (f.minLength !== undefined) prop.minLength = f.minLength;
    if (f.maxLength !== undefined) prop.maxLength = f.maxLength;
    if (f.pattern) prop.pattern = f.pattern;
    if (f.minimum !== undefined) prop.minimum = f.minimum;
    if (f.maximum !== undefined) prop.maximum = f.maximum;
    if (f.minItems !== undefined) prop.minItems = f.minItems;
    if (f.maxItems !== undefined) prop.maxItems = f.maxItems;
    if (f.type === 'object' && f.children && f.children.length > 0) {
      const child = fieldsToSchema(f.children);
      if (child.properties) prop.properties = child.properties;
      if ((child as Record<string, unknown>).required) prop.required = (child as Record<string, unknown>).required;
    }
    properties[f.key] = prop;
  }
  const schema: Record<string, unknown> = { type: 'object', properties, $schema: 'http://json-schema.org/draft-07/schema#' };
  if (required.length > 0) schema.required = required;
  return schema;
}

export default function ActorInputPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const { message } = App.useApp();

  const STORAGE_KEY = `actor_input_${actorId}`;

  /* ── Input Schema 编辑 ── */
  const [fields, setFields] = useState<SchemaField[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [enumInput, setEnumInput] = useState('');
  const [schemaTab, setSchemaTab] = useState<'input' | 'output'>('input');

  /* ── Output Schema 编辑 ── */
  const [outputSchemaText, setOutputSchemaText] = useState('');
  const [savingOutput, setSavingOutput] = useState(false);
  const [outputInitialized, setOutputInitialized] = useState(false);
  const [outputFields, setOutputFields] = useState<OutputField[]>([]);
  const [outputSelectedIdx, setOutputSelectedIdx] = useState(0);
  const [syncing, setSyncing] = useState(false); // prevent circular update

  /* ── 运行参数 ── */
  const [running, setRunning] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, unknown>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch { return {}; }
  });

  useEffect(() => {
    if (!actorId) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(formValues));
  }, [formValues, actorId]);

  /* ── 初始化 Input Schema ── */
  useEffect(() => {
    if (initialized || !actor) return;
    const parsed = schemaToFields(actor.inputSchema);
    if (parsed.length > 0) { setFields(parsed); }
    else {
      setFields([
        { key: 'url', title: 'URL', description: '要爬取的目标网址', type: 'string', default: 'https://example.com', required: true },
        { key: 'maxItems', title: '最大采集数', description: '限制采集条目数量', type: 'integer', default: 100, required: false },
      ]);
    }
    setInitialized(true);
  }, [actor, initialized]);

  /* ── 初始化 Output Schema ── */
  useEffect(() => {
    if (outputInitialized || !actor) return;
    try {
      const raw = actor.outputSchema;
      let text = '{\n  "actorOutputSchemaVersion": 1,\n  "title": "Output schema",\n  "properties": {}\n}';
      if (raw && typeof raw === 'string') {
        const parsed = JSON.parse(raw);
        text = JSON.stringify(parsed, null, 2);
        setOutputFields(parseOutputJson(text));
      } else if (raw && typeof raw === 'object') {
        text = JSON.stringify(raw, null, 2);
        setOutputFields(parseOutputJson(text));
      }
      setOutputSchemaText(text);
    } catch {
      setOutputSchemaText('{\n  "actorOutputSchemaVersion": 1,\n  "title": "Output schema",\n  "properties": {}\n}');
    }
    setOutputInitialized(true);
  }, [actor, outputInitialized]);

  /* ── 同步 Output Fields ↔ JSON ── */
  const syncOutputFieldsToJson = (outFields: OutputField[]) => {
    if (syncing) return;
    setSyncing(true);
    const base: Record<string, unknown> = {
      actorOutputSchemaVersion: 1,
      title: 'Output schema',
    };
    try {
      const current = JSON.parse(outputSchemaText);
      for (const k of Object.keys(current)) {
        if (k !== 'properties') base[k] = current[k];
      }
    } catch { }
    const properties: Record<string, unknown> = {};
    for (const f of outFields) {
      const prop: Record<string, unknown> = { type: 'string', title: f.title, template: f.template };
      if (f.description) prop.description = f.description;
      properties[f.key] = prop;
    }
    base.properties = properties;
    setOutputSchemaText(JSON.stringify(base, null, 2));
    setTimeout(() => setSyncing(false), 0);
  };

  const parseOutputJson = (text: string): OutputField[] => {
    try {
      const parsed = JSON.parse(text);
      const props = parsed.properties;
      if (!props || typeof props !== 'object') return [];
      return Object.entries(props as Record<string, Record<string, unknown>>).map(([key, def]) => ({
        key,
        title: (def.title as string) || key,
        description: (def.description as string) || '',
        template: (def.template as string) || '',
      }));
    } catch {
      return [];
    }
  };

  const handleOutputJsonChange = (text: string) => {
    if (syncing) return;
    setOutputSchemaText(text);
    const parsedFields = parseOutputJson(text);
    setOutputFields(parsedFields);
    if (parsedFields.length > 0 && outputSelectedIdx >= parsedFields.length) {
      setOutputSelectedIdx(0);
    }
  };

  const selected = fields[selectedIdx];

  /* ── Input Schema 字段操作 ── */
  const addField = () => {
    const key = `param_${fields.length + 1}`;
    setFields([...fields, { key, title: key, description: '', type: 'string', default: '', required: false }]);
    setSelectedIdx(fields.length);
  };

  const removeField = (idx: number) => {
    setFields(fields.filter((_, i) => i !== idx));
    setSelectedIdx(Math.max(0, Math.min(selectedIdx, fields.length - 2)));
  };

  const moveField = (idx: number, dir: number) => {
    const target = idx + dir;
    if (target < 0 || target >= fields.length) return;
    const next = [...fields];[next[idx], next[target]] = [next[target], next[idx]];
    setFields(next); setSelectedIdx(target);
  };

  const updateField = (idx: number, patch: Partial<SchemaField>) => {
    setFields(fields.map((f, i) => {
      if (i !== idx) return f;
      const merged = { ...f, ...patch };
      if (patch.type && patch.type !== f.type) {
        if (patch.type !== 'string') { merged.minLength = undefined; merged.maxLength = undefined; merged.pattern = undefined; merged.enum = undefined; }
        if (patch.type !== 'number' && patch.type !== 'integer') { merged.minimum = undefined; merged.maximum = undefined; }
        if (patch.type !== 'array') { merged.minItems = undefined; merged.maxItems = undefined; }
        if (patch.type !== 'boolean') merged.default = patch.type === 'number' || patch.type === 'integer' ? 0 : '';
        else merged.default = false;
      }
      return merged;
    }));
  };

  /* ── Output Schema 字段操作 ── */
  const addOutputField = () => {
    const key = `field_${outputFields.length + 1}`;
    const newFields: OutputField[] = [...outputFields, { key, title: key, description: '', template: '' }];
    setOutputFields(newFields);
    setOutputSelectedIdx(outputFields.length);
    syncOutputFieldsToJson(newFields);
  };

  const removeOutputField = (idx: number) => {
    const newFields = outputFields.filter((_, i) => i !== idx);
    setOutputFields(newFields);
    setOutputSelectedIdx(Math.max(0, Math.min(outputSelectedIdx, newFields.length - 1)));
    syncOutputFieldsToJson(newFields);
  };

  const moveOutputField = (idx: number, dir: number) => {
    const target = idx + dir;
    if (target < 0 || target >= outputFields.length) return;
    const next = [...outputFields];[next[idx], next[target]] = [next[target], next[idx]];
    setOutputFields(next); setOutputSelectedIdx(target);
    syncOutputFieldsToJson(next);
  };

  const updateOutputField = (idx: number, patch: Partial<OutputField>) => {
    const newFields = outputFields.map((f, i) => (i !== idx ? f : { ...f, ...patch }));
    setOutputFields(newFields);
    syncOutputFieldsToJson(newFields);
  };

  /* ── 保存 Input Schema ── */
  const handleSaveSchema = async () => {
    if (!actorId) return;
    const invalid = fields.some(f => !f.key || !/^[a-zA-Z_]\w*$/.test(f.key));
    if (invalid) { message.error('字段名只能包含字母、数字、下划线，且不能以数字开头'); return; }
    setSaving(true);
    try {
      const schema = fieldsToSchema(fields);
      const r = await fetch(`/v2/acts/${actorId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputSchema: schema }),
      });
      const j = await r.json();
      if (j && j.data !== undefined) message.success(`Input Schema 已保存（${fields.length} 个字段）`);
      else message.error(j.msg || '保存失败');
    } catch { message.error('请求失败'); }
    setSaving(false);
  };

  /* ── 保存 Output Schema ── */
  const handleSaveOutputSchema = async () => {
    if (!actorId) return;
    setSavingOutput(true);
    try {
      JSON.parse(outputSchemaText); // validate
      const r = await fetch(`/v2/acts/${actorId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outputSchema: outputSchemaText }),
      });
      const j = await r.json();
      if (j && j.data !== undefined) message.success('Output Schema 已保存');
      else message.error(j.msg || '保存失败');
    } catch {
      message.error('JSON 格式错误，请检查后重试');
    }
    setSavingOutput(false);
  };

  /* ── 格式化 Output Schema ── */
  const handleFormatOutput = () => {
    try {
      setOutputSchemaText(JSON.stringify(JSON.parse(outputSchemaText), null, 2));
      message.success('已格式化');
    } catch {
      message.error('JSON 格式错误');
    }
  };

  /* ── 运行 ── */
  const handleStart = async () => {
    setRunning(true);
    try {
      const r = await fetch(`/v2/acts/${actorId}/runs`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: formValues }),
      });
      const j = await r.json();
      if (j && j.data !== undefined) navigate(`/apify/actors/runs/${j.data?.runId || j.data?.id}#log`);
      else { setRunning(false); message.error(j.msg || '启动失败'); }
    } catch { setRunning(false); message.error('请求失败'); }
  };

  /* ── 表单渲染 ── */
  const renderFormField = (f: SchemaField, parentKey = ''): React.ReactNode => {
    const fullKey = parentKey ? `${parentKey}.${f.key}` : f.key;
    const val = formValues[fullKey] ?? f.default ?? '';

    switch (f.type) {
      case 'boolean':
        return <Checkbox checked={!!val} onChange={e => setFormValues(p => ({ ...p, [fullKey]: e.target.checked }))}>
          {f.title}
        </Checkbox>;
      case 'number':
      case 'integer':
        return <InputNumber min={f.minimum} max={f.maximum}
          value={Number(val) || 0} onChange={v => setFormValues(p => ({ ...p, [fullKey]: v }))} />;
      case 'array':
        return <Input.TextArea rows={2} placeholder="逗号分隔"
          value={Array.isArray(val) ? val.join(', ') : String(val)}
          onChange={e => {
            const items = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
            if (f.minItems && items.length < f.minItems) return;
            if (f.maxItems && items.length > f.maxItems) return;
            setFormValues(p => ({ ...p, [fullKey]: items }));
          }} />;
      case 'object':
        return f.children && f.children.length > 0 ? (
          <Card size="small" variant="outlined" styles={{ body: { padding: 8 } }}>
            {f.children.map(child => (
              <div key={child.key}>
                <Text>{child.title}</Text>
                {renderFormField(child, fullKey)}
              </div>
            ))}
          </Card>
        ) : <Input value={String(val)} onChange={e => setFormValues(p => ({ ...p, [fullKey]: e.target.value }))} />;
      default:
        if (f.pattern === '^\\d{4}-\\d{2}-\\d{2}$' || f.pattern === '^\\\\d{4}-\\\\d{2}-\\\\d{2}$') {
          const dateVal = val && typeof val === 'string' && val.length === 10 ? dayjs(val) : null;
          return (
            <DatePicker value={dateVal}
              onChange={(d) => setFormValues(p => ({ ...p, [fullKey]: d ? d.format('YYYY-MM-DD') : '' }))}
              placeholder={f.description || '选择日期'} format="YYYY-MM-DD" />
          );
        }
        if (f.enum && f.enum.length > 0) {
          return <Select value={String(val)} onChange={v => setFormValues(p => ({ ...p, [fullKey]: v }))}
            options={f.enum.map(v => ({ label: v, value: v }))} />;
        }
        return <Input value={String(val)} onChange={e => setFormValues(p => ({ ...p, [fullKey]: e.target.value }))}
          placeholder={f.description} maxLength={f.maxLength || undefined} />;
    }
  };

  const handleAddEnum = () => {
    if (!enumInput.trim()) return;
    const current = selected?.enum || [];
    if (current.includes(enumInput.trim())) { message.warning('重复的枚举值'); return; }
    updateField(selectedIdx, { enum: [...current, enumInput.trim()] });
    setEnumInput('');
  };

  const runFields = useMemo(() => schemaToFields(actor?.inputSchema), [actor]);

  if (loading || !actor) return <PageLoader />;

  const outputSelected = outputFields[outputSelectedIdx];

  const outputFieldListMenuItems = outputFields.map((f, i) => ({
    key: String(i),
    icon: <Text>◈</Text>,
    label: (
      <Flex align="center" gap="small">
        <Text ellipsis>{f.title || f.key}</Text>
      </Flex>
    ),
  }));

  const fieldListMenuItems = fields.map((f, i) => ({
    key: String(i),
    icon: <Text>{TYPE_ICONS[f.type] || '?'}</Text>,
    label: f.title || f.key,
  }));

  return (
    <Tabs
      activeKey={schemaTab}
      onChange={k => setSchemaTab(k as 'input' | 'output')}
      items={[
        {
          key: 'input',
          label: 'Input Schema',
          children: (
            <Row gutter={16}>
              <Col flex="1" style={{ minWidth: 0 }}>
                {/* ════════════ Input Schema 编辑 ════════════ */}
                <Card
                  size="small"
                  title={<Text strong>Input Schema</Text>}
                  extra={
                    <Flex gap="small">
                      <Button size="small" onClick={() => setShowPreview(!showPreview)} icon={<EyeOutlined />}>
                        {showPreview ? '收起预览' : '预览表单'}
                      </Button>
                      <Button size="small" type="primary" loading={saving} onClick={handleSaveSchema}>保存</Button>
                    </Flex>
                  }
                >
                  <Row gutter={16}>
                    <Col span={4}>
                      <Flex justify="space-between" align="center">
                        <Text strong style={{ fontSize: 13 }}>字段列表</Text>
                        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addField}>添加</Button>
                      </Flex>
                      {fields.length === 0 ? (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无字段" />
                      ) : (
                        <Menu
                          mode="inline"
                          selectedKeys={[String(selectedIdx)]}
                          onClick={({ key }) => setSelectedIdx(Number(key))}
                          items={fieldListMenuItems}
                          style={{ border: 'none' }}
                        />
                      )}
                    </Col>

                    <Col span={16}>
                      {selected ? (
                        <Form layout="vertical" size="small">
                          <Form.Item label="字段名（key）">
                            <Input size="small" value={selected.key}
                              onChange={e => updateField(selectedIdx, { key: e.target.value.replace(/\s/g, '_'), title: e.target.value })} />
                          </Form.Item>
                          <Form.Item label="显示名称（title）">
                            <Input size="small" value={selected.title}
                              onChange={e => updateField(selectedIdx, { title: e.target.value })} />
                          </Form.Item>
                          <Form.Item label="类型">
                            <Select size="small" value={selected.type}
                              onChange={v => updateField(selectedIdx, { type: v as SchemaField['type'] })}
                              options={TYPE_OPTIONS} />
                          </Form.Item>
                          <Form.Item label="描述（description / tooltip）">
                            <Input.TextArea size="small" rows={2} value={selected.description}
                              onChange={e => updateField(selectedIdx, { description: e.target.value })} />
                          </Form.Item>

                          {selected.type === 'string' && (
                            <>
                              <Form.Item label="枚举值">
                                <Flex wrap="wrap" gap={4}>
                                  {(selected.enum || []).map(v => (
                                    <Tag key={v} closable color="blue"
                                      onClose={() => updateField(selectedIdx, { enum: (selected.enum || []).filter(e => e !== v) })}>
                                      {v}
                                    </Tag>
                                  ))}
                                </Flex>
                                <Input.Search size="small" placeholder="输入后回车添加" value={enumInput}
                                  onChange={e => setEnumInput(e.target.value)} onSearch={handleAddEnum} enterButton="添加" />
                              </Form.Item>
                              <Row gutter={8}>
                                <Col span={12}>
                                  <Form.Item label="最短长度">
                                    <InputNumber size="small" min={0}
                                      value={selected.minLength} onChange={v => updateField(selectedIdx, { minLength: v ?? undefined })} />
                                  </Form.Item>
                                </Col>
                                <Col span={12}>
                                  <Form.Item label="最长长度">
                                    <InputNumber size="small" min={0}
                                      value={selected.maxLength} onChange={v => updateField(selectedIdx, { maxLength: v ?? undefined })} />
                                  </Form.Item>
                                </Col>
                              </Row>
                              <Form.Item label="正则校验（pattern）">
                                <Input size="small" placeholder="如: ^https?://" value={selected.pattern || ''}
                                  onChange={e => updateField(selectedIdx, { pattern: e.target.value || undefined })} />
                              </Form.Item>
                            </>
                          )}

                          {(selected.type === 'number' || selected.type === 'integer') && (
                            <Row gutter={8}>
                              <Col span={12}>
                                <Form.Item label="最小值">
                                  <InputNumber size="small"
                                    value={selected.minimum} onChange={v => updateField(selectedIdx, { minimum: v ?? undefined })} />
                                </Form.Item>
                              </Col>
                              <Col span={12}>
                                <Form.Item label="最大值">
                                  <InputNumber size="small"
                                    value={selected.maximum} onChange={v => updateField(selectedIdx, { maximum: v ?? undefined })} />
                                </Form.Item>
                              </Col>
                            </Row>
                          )}

                          {selected.type === 'array' && (
                            <Row gutter={8}>
                              <Col span={12}>
                                <Form.Item label="最少项数">
                                  <InputNumber size="small" min={0}
                                    value={selected.minItems} onChange={v => updateField(selectedIdx, { minItems: v ?? undefined })} />
                                </Form.Item>
                              </Col>
                              <Col span={12}>
                                <Form.Item label="最多项数">
                                  <InputNumber size="small" min={0}
                                    value={selected.maxItems} onChange={v => updateField(selectedIdx, { maxItems: v ?? undefined })} />
                                </Form.Item>
                              </Col>
                            </Row>
                          )}

                          {selected.type !== 'boolean' && selected.type !== 'object' && (
                            <Form.Item label="默认值">
                              {(selected.type === 'number' || selected.type === 'integer') ? (
                                <InputNumber size="small" value={Number(selected.default) || 0}
                                  onChange={v => updateField(selectedIdx, { default: v })} />
                              ) : (
                                <Input size="small" value={String(selected.default || '')}
                                  onChange={e => updateField(selectedIdx, { default: e.target.value })} />
                              )}
                            </Form.Item>
                          )}

                          <Form.Item label="必填">
                            <Flex align="center" gap="small">
                              <Switch size="small" checked={selected.required}
                                onChange={v => updateField(selectedIdx, { required: v })} />
                              {selected.required && <Text type="danger">运行时必须提供</Text>}
                            </Flex>
                          </Form.Item>
                        </Form>
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择左侧字段查看属性" />
                      )}

                      {selected && (
                        <Flex gap="small" justify="space-between">
                          <Space>
                            <Button size="small" icon={<ArrowUpOutlined />} disabled={selectedIdx === 0} onClick={() => moveField(selectedIdx, -1)} />
                            <Button size="small" icon={<ArrowDownOutlined />} disabled={selectedIdx === fields.length - 1} onClick={() => moveField(selectedIdx, 1)} />
                            <Button size="small" danger icon={<DeleteOutlined />} onClick={() => removeField(selectedIdx)} />
                          </Space>
                        </Flex>
                      )}

                      {showPreview && (
                        <>
                          <Divider />
                          <Card size="small" variant="outlined">
                            <Text type="secondary"><EyeOutlined /> 实时预览 — 运行时将按此表单展示</Text>
                            {fields.map(f => (
                              <div key={f.key}>
                                <Flex align="center" gap={4}>
                                  {f.title}{f.required && <Text type="danger">*</Text>}
                                  {f.description && <Tooltip title={f.description}><Text type="secondary"> ⓘ</Text></Tooltip>}
                                </Flex>
                                {renderFormField(f)}
                              </div>
                            ))}
                          </Card>
                        </>
                      )}
                    </Col>
                  </Row>
                </Card>
              </Col>

              <Col flex="0 0 480px">
                {/* ════════════ 运行参数 ════════════ */}
                <Card size="small" title="运行参数">
                  {runFields.length === 0 ? (
                    actor.inputSchema && Object.keys(actor.inputSchema).length > 0 ? (
                      <pre>
                        {JSON.stringify(actor.inputSchema, null, 2)}
                      </pre>
                    ) : (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="未定义 Input Schema" />
                    )
                  ) : (
                    <>
                      {runFields.map(f => (
                        <div key={f.key}>
                          {f.type !== 'boolean' && (
                            <div>
                              {f.title}
                              {f.required && <Text type="danger"> *</Text>}
                              {f.description && <Text type="secondary"> ({f.description})</Text>}
                            </div>
                          )}
                          {renderFormField(f)}
                        </div>
                      ))}
                    </>
                  )}

                  {runFields.length > 0 && (
                    <>
                      <Divider />
                      <Button type="primary" block size="large" icon={<PlayCircleOutlined />} onClick={handleStart} disabled={running} loading={running}>
                        启动运行
                      </Button>
                    </>
                  )}
                </Card>
              </Col>
            </Row>
          ),
        },
        {
          key: 'output',
          label: 'Output Schema',
          children: (
            <Row gutter={16}>
              <Col flex="1" style={{ minWidth: 0 }}>
                <Card
                  size="small"
                  title={<Text strong>Output Schema</Text>}
                  extra={
                    <Flex gap="small">
                      <Button size="small" type="primary" loading={savingOutput} onClick={handleSaveOutputSchema}>保存</Button>
                    </Flex>
                  }
                >
                  <Row gutter={16}>
                    <Col xs={24} md={7} lg={6}>
                      <Flex justify="space-between" align="center">
                        <Text strong style={{ fontSize: 13 }}>字段列表</Text>
                        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addOutputField}>添加</Button>
                      </Flex>
                      {outputFields.length === 0 ? (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无字段" />
                      ) : (
                        <Menu
                          mode="inline"
                          selectedKeys={[String(outputSelectedIdx)]}
                          onClick={({ key }) => setOutputSelectedIdx(Number(key))}
                          items={outputFieldListMenuItems}
                          style={{ border: 'none' }}
                        />
                      )}
                    </Col>

                    <Col xs={24} md={17} lg={18}>
                      {outputSelected ? (
                        <Form layout="vertical" size="small">
                          <Form.Item label="字段名（key）">
                            <Input size="small" value={outputSelected.key}
                              onChange={e => updateOutputField(outputSelectedIdx, { key: e.target.value.replace(/\s/g, '_'), title: e.target.value })} />
                          </Form.Item>
                          <Form.Item label="显示名称（title）">
                            <Input size="small" value={outputSelected.title}
                              onChange={e => updateOutputField(outputSelectedIdx, { title: e.target.value })} />
                          </Form.Item>
                          <Form.Item label="描述（description）">
                            <Input.TextArea size="small" rows={2} value={outputSelected.description}
                              onChange={e => updateOutputField(outputSelectedIdx, { description: e.target.value })} />
                          </Form.Item>
                          <Form.Item label="模板（template）" extra="使用 {{variable}} 语法生成输出链接，如 {{links.apiDefaultDatasetUrl}}/items">
                            <Input.TextArea size="small" rows={3} value={outputSelected.template}
                              onChange={e => updateOutputField(outputSelectedIdx, { template: e.target.value })} />
                          </Form.Item>
                        </Form>
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择左侧字段查看属性" />
                      )}

                      {outputSelected && (
                        <Flex gap="small" justify="space-between">
                          <Space>
                            <Button size="small" icon={<ArrowUpOutlined />} disabled={outputSelectedIdx === 0} onClick={() => moveOutputField(outputSelectedIdx, -1)} />
                            <Button size="small" icon={<ArrowDownOutlined />} disabled={outputSelectedIdx === outputFields.length - 1} onClick={() => moveOutputField(outputSelectedIdx, 1)} />
                            <Button size="small" danger icon={<DeleteOutlined />} onClick={() => removeOutputField(outputSelectedIdx)} />
                          </Space>
                        </Flex>
                      )}
                    </Col>
                  </Row>
                </Card>
              </Col>

              <Col flex="0 0 380px">
                <Card
                  size="small"
                  title={<Text strong>JSON</Text>}
                  extra={
                    <Button size="small" onClick={handleFormatOutput}>格式化</Button>
                  }
                >
                  <Input.TextArea
                    rows={24}
                    value={outputSchemaText}
                    onChange={e => handleOutputJsonChange(e.target.value)}
                    placeholder="输入 JSON Schema"
                    style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 13 }}
                  />
                </Card>
              </Col>
            </Row>
          ),
        },
      ]}
    />
  );
}
