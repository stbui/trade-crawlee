'use client';

/**
 * Actor Input/Schema 页 — 零代码可视化 Schema 编辑器（全链路闭环）
 *
 * 完整闭环：
 *   可视化配置 → 生成 Draft 7 JSON Schema → 持久化入库（apify_actor.input_schema）
 *   → 运行时自动解析 Schema → antd 表单渲染 → 提交运行携带 input 参数
 *   → Crawlee 执行器通过类似 Apify.getInput() 的方式读取
 *
 * 内置约束：
 *   • 全部可视化操作，零手写 JSON（也保留 JSON 源码模式作为高级入口）
 *   • 生成的 Schema 符合 JSON Schema Draft 7，兼容 Apify Actor 生态
 *   • 字段名/类型/默认值/校验规则/枚举/提示文案 全部持久化，重启不丢失
 *   • 支持嵌套 Object 子属性编辑
 */

import { PlusOutlined, DeleteOutlined, ArrowUpOutlined, ArrowDownOutlined, EyeOutlined } from '@ant-design/icons';
import { useOne } from '@refinedev/core';
import { App, Input, Select, Switch, InputNumber, Checkbox, Button, Tabs, Tag, Tooltip, DatePicker } from 'antd';
import dayjs from 'dayjs';
import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import { THEME, StrokeIcon, ICONS } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';


const T = THEME;

/* ── 样式 ── */
const Container = styled.div`display:flex;gap:2.4rem;max-width:1400px;`;
const MainCol = styled.div`flex:1;min-width:0;`;
const SideCol = styled.div`width:320px;flex-shrink:0;`;
const SectionTitle = styled.h3`font-size:1.6rem;font-weight:600;color:${T.text};margin:0 0 1rem;font-family:Inter,sans-serif;`;

const Card = styled.div`background:${T.bg};border:1px solid ${T.border};border-radius:8px;overflow:hidden;margin-bottom:1.6rem;`;
const CardHeader = styled.div`display:flex;align-items:center;justify-content:space-between;padding:0.8rem 1.2rem;background:${T.bgMuted};border-bottom:1px solid ${T.border};font-size:1.2rem;font-weight:500;`;
const CardBody = styled.div`padding:1.2rem;`;

const ConfigCard = styled.div`background:${T.bg};border:1px solid ${T.border};border-radius:8px;padding:1rem;margin-bottom:0.8rem;`;
const ConfigRow = styled.div`display:flex;justify-content:space-between;align-items:center;`;
const ConfigLabel = styled.div`font-size:1.2rem;color:${T.textMuted};`;
const ConfigValue = styled.div`font-size:1.4rem;font-weight:500;color:${T.text};`;
const RunBtn = styled.button`display:flex;align-items:center;justify-content:center;gap:0.4rem;width:100%;height:36px;border:none;border-radius:6px;background:${T.primary};color:#fff;font-size:1.4rem;font-weight:500;font-family:Inter,sans-serif;cursor:pointer;margin-top:0.8rem;&:hover{background:#1a5ae0;}&:disabled{opacity:0.6;}`;

const EditorLayout = styled.div`display:grid;grid-template-columns:240px 1fr;gap:1.6rem;min-height:420px;`;
const FieldList = styled.div`border-right:1px solid ${T.border};padding-right:1.6rem;min-height:350px;`;
const FieldRow = styled.div<{ $selected: boolean }>`
  display:flex;align-items:center;gap:0.6rem;padding:0.6rem 0.8rem;border-radius:6px;
  cursor:pointer;margin-bottom:0.3rem;transition:all .12s;
  background:${p => p.$selected ? T.infoBg : 'transparent'};
  border:1px solid ${p => p.$selected ? T.primary : 'transparent'};
  &:hover{background:${p => p.$selected ? T.infoBg : T.hover};}
`;
const FieldIcon = styled.span`font-size:1.4rem;width:22px;text-align:center;flex-shrink:0;color:${T.textMuted};`;
const FieldName = styled.span`flex:1;font-size:1.2rem;font-weight:500;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const FieldTypeTag = styled.span`font-size:1.1rem;color:${T.textMuted};background:${T.chipBg};padding:0.1rem 0.5rem;border-radius:3px;flex-shrink:0;`;

const PropPanel = styled.div`padding-left:1.6rem;`;
const PropGroup = styled.div`margin-bottom:1rem;`;
const PropLabel = styled.div`font-size:1.1rem;font-weight:500;color:${T.textMuted};margin-bottom:0.3rem;`;
const Toolbar = styled.div`display:flex;gap:0.6rem;margin-top:1.2rem;padding-top:1.2rem;border-top:1px solid ${T.border};`;

const TabsW = styled.div`display:flex;gap:0;margin-bottom:1.2rem;border-bottom:1px solid ${T.border};`;
const TabBtn = styled.button<{ $active: boolean }>`
  padding:0.6rem 1.2rem;font-size:1.3rem;font-weight:${p => p.$active ? 600 : 400};
  border:none;background:none;cursor:pointer;
  color:${p => p.$active ? T.text : T.textMuted};border-bottom:2px solid ${p => p.$active ? T.primary : 'transparent'};
  margin-bottom:-1px;transition:all .12s;&:hover{color:${T.text};}
`;

const FormField = styled.div`margin-bottom:1rem;`;
const FieldLabel = styled.label`display:block;font-size:1.2rem;font-weight:500;color:${T.text};margin-bottom:0.3rem;`;
const FieldDesc = styled.span`font-size:1.1rem;color:${T.textMuted};`;

const JsonPre = styled.pre`font-family:'IBM Plex Mono',monospace;font-size:1.2rem;line-height:1.7;color:${T.text};margin:0;white-space:pre-wrap;word-break:break-word;`;
const JsonTextarea = styled.textarea`width:100%;min-height:300px;font-family:'IBM Plex Mono',monospace;font-size:1.2rem;line-height:1.7;padding:1rem;border:1px solid ${T.border};border-radius:6px;resize:vertical;color:${T.text};background:${T.bgMuted};&:focus{border-color:${T.primary};outline:none;}`;

const PreviewPane = styled.div`padding:1rem;border:1px solid ${T.border};border-radius:6px;background:${T.bgMuted};margin-top:1rem;`;
const PreviewTitle = styled.div`font-size:1.1rem;font-weight:600;color:${T.textMuted};margin-bottom:0.8rem;display:flex;align-items:center;gap:0.4rem;`;

/* ── Schema 类型（Draft 7 增强） ── */
const ALL_TYPES = ['string', 'number', 'integer', 'boolean', 'array', 'object'] as const;

interface SchemaField {
  key: string
  title: string
  description: string
  type: (typeof ALL_TYPES)[number]
  default: unknown
  enum?: string[]
  required: boolean
  // Draft 7 校验扩展
  minLength?: number
  maxLength?: number
  pattern?: string
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
  // 嵌套对象子属性
  children?: SchemaField[]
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
    // Draft 7 校验
    if (f.minLength !== undefined) prop.minLength = f.minLength;
    if (f.maxLength !== undefined) prop.maxLength = f.maxLength;
    if (f.pattern) prop.pattern = f.pattern;
    if (f.minimum !== undefined) prop.minimum = f.minimum;
    if (f.maximum !== undefined) prop.maximum = f.maximum;
    if (f.minItems !== undefined) prop.minItems = f.minItems;
    if (f.maxItems !== undefined) prop.maxItems = f.maxItems;
    // 嵌套对象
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

  const [mode, setMode] = useState<'edit' | 'run' | 'json'>('edit');
  const [fields, setFields] = useState<SchemaField[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, unknown>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch { return {}; }
  });
  const [jsonText, setJsonText] = useState('');
  const [saving, setSaving] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [enumInput, setEnumInput] = useState('');

  // 运行参数变化时保存到 localStorage，刷新不丢失
  useEffect(() => {
    if (!actorId) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(formValues));
  }, [formValues, actorId]);

  useEffect(() => {
    if (initialized || !actor) return;
    const parsed = schemaToFields(actor.inputSchema);
    if (parsed.length > 0) { setFields(parsed); setMode('edit'); }
    else {
      // 首次无 Schema：自动生成示例字段引导
      setFields([
        { key: 'url', title: 'URL', description: '要爬取的目标网址', type: 'string', default: 'https://example.com', required: true },
        { key: 'maxItems', title: '最大采集数', description: '限制采集条目数量', type: 'integer', default: 100, required: false },
      ]);
    }
    setJsonText(JSON.stringify(actor.inputSchema || {}, null, 2));
    setInitialized(true);
  }, [actor, initialized]);

  const selected = fields[selectedIdx];

  /* ── 字段操作 ── */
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
    const next = [...fields]; [next[idx], next[target]] = [next[target], next[idx]];
    setFields(next); setSelectedIdx(target);
  };

  const updateField = (idx: number, patch: Partial<SchemaField>) => {
    setFields(fields.map((f, i) => {
      if (i !== idx) return f;
      const merged = { ...f, ...patch };
      // 类型切换时清理不相关的校验规则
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

  /* ── 保存 Schema ── */
  const handleSaveSchema = async () => {
    if (!actorId) return;
    const invalid = fields.some(f => !f.key || !/^[a-zA-Z_]\w*$/.test(f.key));
    if (invalid) { message.error('字段名只能包含字母、数字、下划线，且不能以数字开头'); return; }
    setSaving(true);
    try {
      const schema = fieldsToSchema(fields);
      const r = await fetch(`/api/actors/${actorId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputSchema: schema }),
      });
      const j = await r.json();
      if (j.error_code === 0) message.success(`Schema 已保存（${fields.length} 个字段）`);
      else message.error(j.msg || '保存失败');
    } catch { message.error('请求失败'); }
    setSaving(false);
  };

  /* ── JSON 模式 ── */
  const handleJsonSave = async () => {
    if (!actorId) return;
    try {
      JSON.parse(jsonText); // validate
      const r = await fetch(`/api/actors/${actorId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputSchema: JSON.parse(jsonText) }),
      });
      const j = await r.json();
      if (j.error_code === 0) { message.success('Schema 已保存'); setInitialized(false); }
      else message.error(j.msg || '保存失败');
    } catch { message.error('JSON 格式错误'); }
  };

  /* ── 运行 ── */
  const handleStart = async () => {
    setRunning(true);
    try {
      const r = await fetch(`/api/actors/${actorId}/runs`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: formValues }),
      });
      const j = await r.json();
      if (j.error_code === 0) navigate(`/apify/actors/runs/${j.data.runId || j.data.id}#log`);
      else { setRunning(false); message.error(j.msg || '启动失败'); }
    } catch { setRunning(false); message.error('请求失败'); }
  };

  /* ── 表单渲染（运行时 & 预览共用） ── */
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
        return <InputNumber style={{ width: '100%' }} min={f.minimum} max={f.maximum}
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
          <div style={{ padding: '0.8rem', border: `1px solid ${T.border}`, borderRadius: 6 }}>
            {f.children.map(child => (
              <div key={child.key} style={{ marginBottom: '0.6rem' }}>
                <span style={{ fontSize: '1.2rem', color: T.text }}>{child.title}</span>
                {renderFormField(child, fullKey)}
              </div>
            ))}
          </div>
        ) : <Input value={String(val)} onChange={e => setFormValues(p => ({ ...p, [fullKey]: e.target.value }))} />;
      default:
        // 日期格式字段自动渲染为 DatePicker
        if (f.pattern === '^\\d{4}-\\d{2}-\\d{2}$' || f.pattern === '^\\\\d{4}-\\\\d{2}-\\\\d{2}$') {
          const dateVal = val && typeof val === 'string' && val.length === 10 ? dayjs(val) : null;
          return (
            <DatePicker
              style={{ width: '100%' }}
              value={dateVal}
              onChange={(d) => setFormValues(p => ({ ...p, [fullKey]: d ? d.format('YYYY-MM-DD') : '' }))}
              placeholder={f.description || '选择日期'}
              format="YYYY-MM-DD"
            />
          );
        }
        if (f.enum && f.enum.length > 0) {
          return <Select style={{ width: '100%' }} value={String(val)} onChange={v => setFormValues(p => ({ ...p, [fullKey]: v }))}>
            {f.enum.map(v => <Select.Option key={v} value={v}>{v}</Select.Option>)}
          </Select>;
        }
        return <Input value={String(val)} onChange={e => setFormValues(p => ({ ...p, [fullKey]: e.target.value }))}
          placeholder={f.description} maxLength={f.maxLength || undefined} />;
    }
  };

  /* ── 枚举值编辑器 ── */
  const handleAddEnum = () => {
    if (!enumInput.trim()) return;
    const current = selected?.enum || [];
    if (current.includes(enumInput.trim())) { message.warning('重复的枚举值'); return; }
    updateField(selectedIdx, { enum: [...current, enumInput.trim()] });
    setEnumInput('');
  };

  // useMemo MUST be before any conditional return (React hooks rule)
  const runFields = useMemo(() => schemaToFields(actor?.inputSchema), [actor]);

  if (loading || !actor) return <PageLoader />;

  return (
    <Container>
      <MainCol>
        <TabsW>
          <TabBtn $active={mode === 'edit'} onClick={() => setMode('edit')}>编辑 Schema</TabBtn>
          <TabBtn $active={mode === 'run'} onClick={() => setMode('run')}>运行参数</TabBtn>
          <TabBtn $active={mode === 'json'} onClick={() => setMode('json')}>JSON 源码</TabBtn>
        </TabsW>

        {/* ════════ 编辑 Schema ════════ */}
        {mode === 'edit' && (
          <EditorLayout>
            <FieldList>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' }}>
                <span style={{ fontSize: '1.2rem', fontWeight: 600, color: T.text }}>字段列表</span>
                <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addField}>添加</Button>
              </div>
              {fields.length === 0 ? (
                <div style={{ padding: '3rem 0', textAlign: 'center', color: T.textMuted, fontSize: '1.3rem' }}>
                  暂无字段 — 点击"添加"创建第一个参数
                </div>
              ) : (
                fields.map((f, i) => (
                  <FieldRow key={`${f.key}-${i}`} $selected={i === selectedIdx} onClick={() => setSelectedIdx(i)}>
                    <FieldIcon>{TYPE_ICONS[f.type] || '?'}</FieldIcon>
                    <FieldName>{f.title || f.key}</FieldName>
                    <FieldTypeTag>{f.type}</FieldTypeTag>
                    {f.required && <span style={{ color: T.dangerText, fontSize: '1rem' }}>*</span>}
                  </FieldRow>
                ))
              )}
            </FieldList>

            {selected ? (
              <PropPanel>
                <div style={{ fontSize: '1.2rem', fontWeight: 600, color: T.text, marginBottom: '1rem' }}>
                  属性：{selected.title || selected.key}
                </div>

                <PropGroup>
                  <PropLabel>字段名（key）</PropLabel>
                  <Input size="small" value={selected.key}
                    onChange={e => updateField(selectedIdx, { key: e.target.value.replace(/\s/g, '_'), title: e.target.value })} />
                </PropGroup>

                <PropGroup>
                  <PropLabel>显示名称（title）</PropLabel>
                  <Input size="small" value={selected.title}
                    onChange={e => updateField(selectedIdx, { title: e.target.value })} />
                </PropGroup>

                <PropGroup>
                  <PropLabel>类型</PropLabel>
                  <Select size="small" style={{ width: '100%' }} value={selected.type}
                    onChange={v => updateField(selectedIdx, { type: v as SchemaField['type'] })}>
                    {TYPE_OPTIONS.map(o => <Select.Option key={o.value} value={o.value}>{o.label}</Select.Option>)}
                  </Select>
                </PropGroup>

                <PropGroup>
                  <PropLabel>描述（description / tooltip）</PropLabel>
                  <Input.TextArea size="small" rows={2} value={selected.description}
                    onChange={e => updateField(selectedIdx, { description: e.target.value })} />
                </PropGroup>

                {/* 字符串：枚举 + 长度校验 + 正则 */}
                {selected.type === 'string' && (
                  <>
                    <PropGroup>
                      <PropLabel>枚举值</PropLabel>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                        {(selected.enum || []).map(v => (
                          <Tag key={v} closable color="blue"
                            onClose={() => updateField(selectedIdx, { enum: (selected.enum || []).filter(e => e !== v) })}>
                            {v}
                          </Tag>
                        ))}
                      </div>
                      <Input.Search size="small" placeholder="输入后回车添加" value={enumInput}
                        onChange={e => setEnumInput(e.target.value)} onSearch={handleAddEnum} enterButton="添加" />
                    </PropGroup>
                    <PropGroup>
                      <PropLabel>最短长度</PropLabel>
                      <InputNumber size="small" style={{ width: '100%' }} min={0}
                        value={selected.minLength} onChange={v => updateField(selectedIdx, { minLength: v ?? undefined })} />
                    </PropGroup>
                    <PropGroup>
                      <PropLabel>最长长度</PropLabel>
                      <InputNumber size="small" style={{ width: '100%' }} min={0}
                        value={selected.maxLength} onChange={v => updateField(selectedIdx, { maxLength: v ?? undefined })} />
                    </PropGroup>
                    <PropGroup>
                      <PropLabel>正则校验（pattern）</PropLabel>
                      <Input size="small" placeholder="如: ^https?://" value={selected.pattern || ''}
                        onChange={e => updateField(selectedIdx, { pattern: e.target.value || undefined })} />
                    </PropGroup>
                  </>
                )}

                {/* 数值：范围校验 */}
                {(selected.type === 'number' || selected.type === 'integer') && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <PropGroup>
                      <PropLabel>最小值</PropLabel>
                      <InputNumber size="small" style={{ width: '100%' }}
                        value={selected.minimum} onChange={v => updateField(selectedIdx, { minimum: v ?? undefined })} />
                    </PropGroup>
                    <PropGroup>
                      <PropLabel>最大值</PropLabel>
                      <InputNumber size="small" style={{ width: '100%' }}
                        value={selected.maximum} onChange={v => updateField(selectedIdx, { maximum: v ?? undefined })} />
                    </PropGroup>
                  </div>
                )}

                {/* 数组：长度校验 */}
                {selected.type === 'array' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <PropGroup>
                      <PropLabel>最少项数</PropLabel>
                      <InputNumber size="small" style={{ width: '100%' }} min={0}
                        value={selected.minItems} onChange={v => updateField(selectedIdx, { minItems: v ?? undefined })} />
                    </PropGroup>
                    <PropGroup>
                      <PropLabel>最多项数</PropLabel>
                      <InputNumber size="small" style={{ width: '100%' }} min={0}
                        value={selected.maxItems} onChange={v => updateField(selectedIdx, { maxItems: v ?? undefined })} />
                    </PropGroup>
                  </div>
                )}

                {/* 默认值 + 必填 */}
                {selected.type !== 'boolean' && selected.type !== 'object' && (
                  <PropGroup>
                    <PropLabel>默认值</PropLabel>
                    {(selected.type === 'number' || selected.type === 'integer') ? (
                      <InputNumber size="small" style={{ width: '100%' }} value={Number(selected.default) || 0}
                        onChange={v => updateField(selectedIdx, { default: v })} />
                    ) : (
                      <Input size="small" value={String(selected.default || '')}
                        onChange={e => updateField(selectedIdx, { default: e.target.value })} />
                    )}
                  </PropGroup>
                )}

                <PropGroup>
                  <PropLabel>必填</PropLabel>
                  <Switch size="small" checked={selected.required}
                    onChange={v => updateField(selectedIdx, { required: v })} />
                  {selected.required && <span style={{ fontSize: '1.1rem', color: T.dangerText, marginLeft: 8 }}>运行时必须提供</span>}
                </PropGroup>

                <Toolbar>
                  <Button size="small" icon={<ArrowUpOutlined />} disabled={selectedIdx === 0} onClick={() => moveField(selectedIdx, -1)} />
                  <Button size="small" icon={<ArrowDownOutlined />} disabled={selectedIdx === fields.length - 1} onClick={() => moveField(selectedIdx, 1)} />
                  <Button size="small" danger icon={<DeleteOutlined />} onClick={() => removeField(selectedIdx)} />
                  <div style={{ flex: 1 }} />
                  <Button size="small" onClick={() => setShowPreview(!showPreview)} icon={<EyeOutlined />}>
                    {showPreview ? '收起预览' : '预览表单'}
                  </Button>
                  <Button size="small" type="primary" loading={saving} onClick={handleSaveSchema}>保存 Schema</Button>
                </Toolbar>

                {/* 实时表单预览 */}
                {showPreview && (
                  <PreviewPane>
                    <PreviewTitle><EyeOutlined /> 实时预览 — 运行时将按此表单展示</PreviewTitle>
                    {fields.map(f => (
                      <div key={f.key} style={{ marginBottom: 10 }}>
                        <div style={{ fontSize: '1.2rem', fontWeight: 500, marginBottom: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                          {f.title}{f.required && <span style={{ color: T.dangerText }}>*</span>}
                          {f.description && <Tooltip title={f.description}><span style={{ color: T.textMuted, fontSize: '1.1rem', cursor: 'help' }}>ⓘ</span></Tooltip>}
                        </div>
                        {renderFormField(f)}
                      </div>
                    ))}
                  </PreviewPane>
                )}
              </PropPanel>
            ) : (
              <PropPanel>
                <div style={{ padding: '4rem 0', textAlign: 'center', color: T.textMuted, fontSize: '1.3rem' }}>
                  选择左侧字段查看属性
                </div>
              </PropPanel>
            )}
          </EditorLayout>
        )}

        {/* ════════ 运行参数 ════════ */}
        {mode === 'run' && (
          runFields.length === 0 ? (
            <Card>
              <CardHeader>输入 Schema</CardHeader>
              <CardBody>
                {actor.inputSchema && Object.keys(actor.inputSchema).length > 0 ? (
                  <JsonPre>{JSON.stringify(actor.inputSchema, null, 2)}</JsonPre>
                ) : (
                  <div style={{ color: T.textMuted, textAlign: 'center', padding: '3rem' }}>
                    未定义输入 Schema — 在"编辑 Schema"页通过可视化编辑器创建
                  </div>
                )}
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <span>运行参数</span>
                <span style={{ fontSize: '1.1rem', color: T.textMuted }}>
                  基于 Input Schema 自动生成 — 共 {runFields.length} 个参数
                </span>
              </CardHeader>
              <CardBody>
                {runFields.map(f => (
                  <FormField key={f.key}>
                    {f.type !== 'boolean' && (
                      <FieldLabel>
                        {f.title}
                        {f.required && <span style={{ color: T.dangerText }}> *</span>}
                        {f.description && <FieldDesc>({f.description})</FieldDesc>}
                      </FieldLabel>
                    )}
                    {renderFormField(f)}
                  </FormField>
                ))}
              </CardBody>
            </Card>
          )
        )}

        {/* ════════ JSON 源码 ════════ */}
        {mode === 'json' && (
          <Card>
            <CardHeader>
              <span>JSON Schema 源码（Draft 7）</span>
              <Button size="small" type="primary" onClick={handleJsonSave}>保存</Button>
            </CardHeader>
            <CardBody>
              <JsonTextarea value={jsonText} onChange={e => setJsonText(e.target.value)} />
              <div style={{ marginTop: '0.8rem', fontSize: '1.1rem', color: T.textMuted }}>
                从可视化编辑器切换到此处将保留最新保存的 Schema。如要同步最新可视化编辑结果，请先在可视化模式保存。
              </div>
            </CardBody>
          </Card>
        )}
      </MainCol>

      {/* ════════ 侧栏 ════════ */}
      <SideCol>
        <SectionTitle>运行</SectionTitle>
        <ConfigCard><ConfigRow><ConfigLabel>超时</ConfigLabel><ConfigValue>{actor.runConfig?.timeoutSec || 300} 秒</ConfigValue></ConfigRow></ConfigCard>
        <ConfigCard><ConfigRow><ConfigLabel>最大并发</ConfigLabel><ConfigValue>{actor.runConfig?.maxConcurrency || 1}</ConfigValue></ConfigRow></ConfigCard>
        <ConfigCard><ConfigRow><ConfigLabel>内存限制</ConfigLabel><ConfigValue>{actor.runConfig?.memoryLimitMb || 512} MB</ConfigValue></ConfigRow></ConfigCard>
        <ConfigCard><ConfigRow><ConfigLabel>版本</ConfigLabel><ConfigValue>{actor.version ? `v${actor.version}` : 'latest'}</ConfigValue></ConfigRow></ConfigCard>
        <RunBtn onClick={handleStart} disabled={running}>
          {running ? '⏳ 启动中…' : <><StrokeIcon d={ICONS.play} /> 启动运行</>}
        </RunBtn>

        {mode === 'edit' && (
          <Card style={{ marginTop: '1.6rem' }}>
            <CardHeader>
              <span>JSON Schema 预览</span>
              <span style={{ fontSize: '1rem', color: T.textMuted }}>Draft 7</span>
            </CardHeader>
            <CardBody>
              <JsonPre style={{ maxHeight: 240, fontSize: '1.05rem', lineHeight: 1.5 }}>
                {fields.length === 0 ? '{}' : JSON.stringify(fieldsToSchema(fields), null, 2)}
              </JsonPre>
              <div style={{ marginTop: '0.6rem', fontSize: '1rem', color: T.textMuted }}>
                $schema: http://json-schema.org/draft-07/schema#<br />
                文件: apify_actor.input_schema → 运行时自动渲染
              </div>
            </CardBody>
          </Card>
        )}
      </SideCol>
    </Container>
  );
}
