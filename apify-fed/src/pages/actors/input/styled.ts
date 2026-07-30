import styled from 'styled-components';

import { THEME } from '@/components';

const T = THEME;

export const Container = styled.div`display:flex;gap:2.4rem;max-width:1400px;`;
export const MainCol = styled.div`flex:1;min-width:0;`;
export const SideCol = styled.div`width:320px;flex-shrink:0;`;
export const SectionTitle = styled.h3`font-size:1.6rem;font-weight:600;color:${T.text};margin:0 0 1rem;font-family:Inter,sans-serif;`;

export const Card = styled.div`background:${T.bg};border:1px solid ${T.border};border-radius:8px;overflow:hidden;margin-bottom:1.6rem;`;
export const CardHeader = styled.div`display:flex;align-items:center;justify-content:space-between;padding:0.8rem 1.2rem;background:${T.bgMuted};border-bottom:1px solid ${T.border};font-size:1.2rem;font-weight:500;`;
export const CardBody = styled.div`padding:1.2rem;`;

export const ConfigCard = styled.div`background:${T.bg};border:1px solid ${T.border};border-radius:8px;padding:1rem;margin-bottom:0.8rem;`;
export const ConfigRow = styled.div`display:flex;justify-content:space-between;align-items:center;`;
export const ConfigLabel = styled.div`font-size:1.2rem;color:${T.textMuted};`;
export const ConfigValue = styled.div`font-size:1.4rem;font-weight:500;color:${T.text};`;
export const RunBtn = styled.button`display:flex;align-items:center;justify-content:center;gap:0.4rem;width:100%;height:36px;border:none;border-radius:6px;background:${T.primary};color:#fff;font-size:1.4rem;font-weight:500;font-family:Inter,sans-serif;cursor:pointer;margin-top:0.8rem;&:hover{background:#1a5ae0;}&:disabled{opacity:0.6;}`;

export const EditorLayout = styled.div`display:grid;grid-template-columns:240px 1fr;gap:1.6rem;min-height:420px;`;
export const FieldList = styled.div`border-right:1px solid ${T.border};padding-right:1.6rem;min-height:350px;`;
export const FieldRow = styled.div<{ $selected: boolean }>`
  display:flex;align-items:center;gap:0.6rem;padding:0.6rem 0.8rem;border-radius:6px;
  cursor:pointer;margin-bottom:0.3rem;transition:all .12s;
  background:${p => p.$selected ? T.infoBg : 'transparent'};
  border:1px solid ${p => p.$selected ? T.primary : 'transparent'};
  &:hover{background:${p => p.$selected ? T.infoBg : T.hover};}
`;
export const FieldIcon = styled.span`font-size:1.4rem;width:22px;text-align:center;flex-shrink:0;color:${T.textMuted};`;
export const FieldName = styled.span`flex:1;font-size:1.2rem;font-weight:500;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
export const FieldTypeTag = styled.span`font-size:1.1rem;color:${T.textMuted};background:${T.chipBg};padding:0.1rem 0.5rem;border-radius:3px;flex-shrink:0;`;

export const PropPanel = styled.div`padding-left:1.6rem;`;
export const PropGroup = styled.div`margin-bottom:1rem;`;
export const PropLabel = styled.div`font-size:1.1rem;font-weight:500;color:${T.textMuted};margin-bottom:0.3rem;`;
export const Toolbar = styled.div`display:flex;gap:0.6rem;margin-top:1.2rem;padding-top:1.2rem;border-top:1px solid ${T.border};`;

export const TabsW = styled.div`display:flex;gap:0;margin-bottom:1.2rem;border-bottom:1px solid ${T.border};`;
export const TabBtn = styled.button<{ $active: boolean }>`
  padding:0.6rem 1.2rem;font-size:1.3rem;font-weight:${p => p.$active ? 600 : 400};
  border:none;background:none;cursor:pointer;
  color:${p => p.$active ? T.text : T.textMuted};border-bottom:2px solid ${p => p.$active ? T.primary : 'transparent'};
  margin-bottom:-1px;transition:all .12s;&:hover{color:${T.text};}
`;

export const FormField = styled.div`margin-bottom:1rem;`;
export const FieldLabel = styled.label`display:block;font-size:1.2rem;font-weight:500;color:${T.text};margin-bottom:0.3rem;`;
export const FieldDesc = styled.span`font-size:1.1rem;color:${T.textMuted};`;

export const JsonPre = styled.pre`font-family:'IBM Plex Mono',monospace;font-size:1.2rem;line-height:1.7;color:${T.text};margin:0;white-space:pre-wrap;word-break:break-word;`;
export const JsonTextarea = styled.textarea`width:100%;min-height:300px;font-family:'IBM Plex Mono',monospace;font-size:1.2rem;line-height:1.7;padding:1rem;border:1px solid ${T.border};border-radius:6px;resize:vertical;color:${T.text};background:${T.bgMuted};&:focus{border-color:${T.primary};outline:none;}`;

export const PreviewPane = styled.div`padding:1rem;border:1px solid ${T.border};border-radius:6px;background:${T.bgMuted};margin-top:1rem;`;
export const PreviewTitle = styled.div`font-size:1.1rem;font-weight:600;color:${T.textMuted};margin-bottom:0.8rem;display:flex;align-items:center;gap:0.4rem;`;

// ── Inline-style extracted components ──
export const FieldListHeader = styled.div`display:flex;justify-content:space-between;align-items:center;margin-bottom:0.8rem;`;
export const FieldListTitle = styled.span`font-size:1.2rem;font-weight:600;color:${T.text};`;
export const FieldListEmpty = styled.div`padding:3rem 0;text-align:center;color:${T.textMuted};font-size:1.3rem;`;
export const PropPanelTitle = styled.div`font-size:1.2rem;font-weight:600;color:${T.text};margin-bottom:1rem;`;
export const EmptyPropState = styled.div`padding:4rem 0;text-align:center;color:${T.textMuted};font-size:1.3rem;`;
export const NestedObjectBox = styled.div`padding:0.8rem;border:1px solid ${T.border};border-radius:6px;`;
export const ChildFieldWrap = styled.div`margin-bottom:0.6rem;`;
export const ChildLabel = styled.span`font-size:1.2rem;color:${T.text};`;
export const EnumWrap = styled.div`display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;`;
export const Grid2Col = styled.div`display:grid;grid-template-columns:1fr 1fr;gap:0.8rem;`;
export const RequiredHint = styled.span`font-size:1.1rem;color:${T.dangerText};margin-left:8px;`;
export const RequiredStar = styled.span`color:${T.dangerText};font-size:1rem;`;
export const RequiredAsterisk = styled.span`color:${T.dangerText};`;
export const PreviewFieldRow = styled.div`margin-bottom:10px;`;
export const PreviewFieldLabel = styled.div`font-size:1.2rem;font-weight:500;margin-bottom:2px;display:flex;align-items:center;gap:4px;`;
export const CardEmptyState = styled.div`color:${T.textMuted};text-align:center;padding:3rem;`;
export const RunParamInfo = styled.span`font-size:1.1rem;color:${T.textMuted};`;
export const JsonNote = styled.div`margin-top:0.8rem;font-size:1.1rem;color:${T.textMuted};`;
export const CardSubtitle = styled.span`font-size:1rem;color:${T.textMuted};`;
export const SchemaInfo = styled.div`margin-top:0.6rem;font-size:1rem;color:${T.textMuted};`;

/* ── Schema 类型（Draft 7 增强） ── */
export const ALL_TYPES = ['string', 'number', 'integer', 'boolean', 'array', 'object'] as const;

export interface SchemaField {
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

export const TYPE_ICONS: Record<string, string> = { string: 'Aa', number: '#', integer: 'ℤ', boolean: '☑', array: '[]', object: '{}' };

export const TYPE_OPTIONS = [
  { value: 'string', label: 'String' },
  { value: 'number', label: 'Number' },
  { value: 'integer', label: 'Integer' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'array', label: 'Array' },
  { value: 'object', label: 'Object' },
];
