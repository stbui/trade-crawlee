/**
 * 离线解析规则（parseRules）定义
 *
 * 存于 http_template.parseRules（与 site 配置平级），模块 B 消费：
 * [
 *   { "urlPattern": "SJTJ", "type": "list", "itemLinkSelector": "a[href]" },
 *   { "urlPattern": "detail", "type": "fields", "fields": [...] },
 *   { "urlPattern": "#/", "type": "spa-fallback" }
 * ]
 * urlPattern 为正则（对 URL 匹配）；空/null → 兜底规则（最后匹配）。
 */

import type { ParseFieldLike } from './parsing-core';

/** 解析规则类型 */
export type ParseRuleType = 'list' | 'fields' | 'spa-fallback';

/** 单条解析规则 */
export interface ParseRule {
  /** URL 正则（new RegExp），空串/缺失 → 兜底规则 */
  urlPattern: string;
  /** 规则类型 */
  type: ParseRuleType;
  /** list 类型：链接阶段（category 分类链接 / detail 正文链接，默认 detail） */
  stage?: 'category' | 'detail';
  /** list 类型：详情链接选择器（a 元素，取 href） */
  itemLinkSelector?: string;
  /** fields 类型：字段抽取配置 */
  fields?: ParseFieldLike[];
  /** spa-fallback 类型：SPA 页面兜底（仅落元数据） */
  spaFields?: ParseFieldLike[];
}

/** 从 http_template 解析 parseRules（容错 + 校验） */
export function parseParseRules(raw: unknown): ParseRule[] {
  if (!Array.isArray(raw)) return [];
  const rules: ParseRule[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const rule = r as Record<string, any>;
    if (!['list', 'fields', 'spa-fallback'].includes(rule.type)) continue;

    const fields = Array.isArray(rule.fields)
      ? rule.fields
          .filter((f: any) => f && typeof f === 'object' && typeof f.name === 'string' && f.name)
          .map((f: any) => ({
            name: f.name,
            selector: String(f.selector || ''),
            engine: f.engine === 'css' || f.engine === 'xpath' ? f.engine : undefined,
            attribute: typeof f.attribute === 'string' ? f.attribute : 'text',
            type: ['string', 'number', 'boolean', 'date', 'auto'].includes(f.type) ? f.type : 'auto',
            defaultValue: f.defaultValue ?? undefined,
          }))
          .filter((f: any) => f.selector)
      : [];

    rules.push({
      urlPattern: typeof rule.urlPattern === 'string' ? rule.urlPattern : '',
      type: rule.type as ParseRuleType,
      stage: rule.type === 'list' && (rule.stage === 'category' || rule.stage === 'detail') ? rule.stage : undefined,
      itemLinkSelector: typeof rule.itemLinkSelector === 'string' ? rule.itemLinkSelector : '',
      fields: rule.type === 'fields' ? fields : undefined,
      spaFields: rule.type === 'spa-fallback' && Array.isArray(rule.spaFields) ? rule.spaFields : undefined,
    });
  }
  return rules;
}

/** 匹配 URL 命中的规则：精确正则优先，空 pattern 兜底 */
export function matchRule(rules: ParseRule[], url: string): ParseRule | null {
  let fallback: ParseRule | null = null;
  for (const rule of rules) {
    if (!rule.urlPattern) {
      fallback = fallback ?? rule;
      continue;
    }
    try {
      const re = new RegExp(rule.urlPattern, 'i');
      if (re.test(url)) return rule;
    } catch {
      // 非法正则跳过
    }
  }
  return fallback;
}

/** 校验 parseTasks 配置（多解析任务），返回错误列表（空 = 通过；规则内容校验从宽） */
export function validateParseTasks(raw: unknown): string[] {
  const errors: string[] = [];
  if (!Array.isArray(raw)) return ['parseTasks 必须是数组'];
  const seen = new Set<string>();
  raw.forEach((t: any, idx: number) => {
    if (!t || typeof t !== 'object') {
      errors.push(`parseTasks[${idx}] 不是对象`);
      return;
    }
    if (typeof t.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(t.id)) {
      errors.push(`parseTasks[${idx}].id 非法（需字母/数字/_/-）`);
    } else if (seen.has(t.id)) {
      errors.push(`parseTasks[${idx}].id 重复: ${t.id}`);
    } else {
      seen.add(t.id);
    }
    if (typeof t.name !== 'string' || !t.name) errors.push(`parseTasks[${idx}].name 必填`);
    if (!Array.isArray(t.rules)) errors.push(`parseTasks[${idx}].rules 必须是数组`);
  });
  return errors;
}

/** 校验 parseRules 配置，返回错误列表（空 = 通过） */
export function validateParseRules(raw: unknown): string[] {
  const errors: string[] = [];
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push('parseRules 为空数组（站点将无解析规则，快照只落库不抽取）');
    return errors;
  }
  raw.forEach((r: any, idx: number) => {
    if (!r || typeof r !== 'object') {
      errors.push(`parseRules[${idx}] 不是对象`);
      return;
    }
    if (!['list', 'fields', 'spa-fallback'].includes(r.type)) {
      errors.push(`parseRules[${idx}].type 非法（list/fields/spa-fallback）`);
    }
    if (r.urlPattern && r.urlPattern !== '') {
      try {
        new RegExp(r.urlPattern);
      } catch {
        errors.push(`parseRules[${idx}].urlPattern 非法正则: ${r.urlPattern}`);
      }
    }
    if (r.type === 'fields' && (!Array.isArray(r.fields) || !r.fields.length)) {
      errors.push(`parseRules[${idx}] fields 类型至少需要一个字段`);
    }
    if (r.type === 'list' && !r.itemLinkSelector) {
      errors.push(`parseRules[${idx}] list 类型需要 itemLinkSelector`);
    }
  });
  return errors;
}
