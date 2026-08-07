/**
 * 离线解析规则（parseRules）单元测试
 *
 * 覆盖：配置解析容错与字段归一化、URL 规则匹配优先级与兜底、配置校验错误列表。
 */

import { parseParseRules, matchRule, validateParseRules } from './parse-rules';

describe('parseParseRules — 配置解析', () => {
  it('非数组返回空数组', () => {
    expect(parseParseRules(undefined)).toEqual([]);
    expect(parseParseRules(null)).toEqual([]);
    expect(parseParseRules({})).toEqual([]);
    expect(parseParseRules('x')).toEqual([]);
  });

  it('非法 type 的行被跳过', () => {
    const rules = parseParseRules([
      { urlPattern: 'list', type: 'invalid-type' },
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    expect(rules).toHaveLength(1);
    expect(rules[0].type).toBe('fields');
  });

  it('fields 中缺 name 或 selector 的字段被丢弃', () => {
    const rules = parseParseRules([
      {
        urlPattern: 'detail',
        type: 'fields',
        fields: [
          { name: 'title', selector: 'h1' },
          { name: 'noSelector' },
          { selector: 'p' },
          { name: '', selector: 'div' },
          'not-an-object',
          null,
        ],
      },
    ]);
    expect(rules[0].fields).toHaveLength(1);
    expect(rules[0].fields![0].name).toBe('title');
  });

  it('字段默认值归一化（engine/attribute/type 缺省）', () => {
    const rules = parseParseRules([
      {
        urlPattern: 'detail',
        type: 'fields',
        fields: [
          { name: 'a', selector: '//h1' },
          { name: 'b', selector: '.price', engine: 'css', type: 'number', attribute: 'attr:href' },
          { name: 'c', selector: 'p', engine: 'bogus' },
        ],
      },
    ]);
    const fields = rules[0].fields!;
    // 引擎缺省：selector 以 / 开头自动走 xpath（engine 保持 undefined）
    expect(fields[0]).toMatchObject({ name: 'a', selector: '//h1', engine: undefined, attribute: 'text', type: 'auto' });
    expect(fields[1]).toMatchObject({ name: 'b', engine: 'css', type: 'number', attribute: 'attr:href' });
    // 非法 engine 归一化为 undefined（运行时自动检测）
    expect(fields[2]).toMatchObject({ name: 'c', engine: undefined });
  });

  it('urlPattern 缺省为空串（兜底规则）', () => {
    const rules = parseParseRules([{ type: 'list', itemLinkSelector: 'a' }]);
    expect(rules[0].urlPattern).toBe('');
  });

  it('spa-fallback 保留 spaFields', () => {
    const rules = parseParseRules([
      { urlPattern: '#/', type: 'spa-fallback', spaFields: [{ name: 'x', selector: 'body' }] },
    ]);
    expect(rules[0].type).toBe('spa-fallback');
    expect(rules[0].spaFields).toHaveLength(1);
  });
});

describe('matchRule — 规则匹配', () => {
  const rules = parseParseRules([
    { urlPattern: 'list|index', type: 'list', itemLinkSelector: 'a' },
    { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    { type: 'fields', fields: [{ name: 'fallback', selector: 'h1' }] },
  ]);

  it('精确正则优先于兜底规则', () => {
    expect(matchRule(rules, 'https://x.com/list/1')?.type).toBe('list');
    expect(matchRule(rules, 'https://x.com/abc/detail/1')?.type).toBe('fields');
  });

  it('大小写不敏感', () => {
    expect(matchRule(rules, 'https://x.com/LIST/1')?.type).toBe('list');
  });

  it('无匹配时返回兜底规则', () => {
    expect(matchRule(rules, 'https://x.com/other')?.fields![0].name).toBe('fallback');
  });

  it('非法正则的行被跳过（不影响其他规则）', () => {
    const r = parseParseRules([
      { urlPattern: 'a[broken', type: 'list', itemLinkSelector: 'a' },
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 't', selector: 'h1' }] },
    ]);
    expect(matchRule(r, 'https://x.com/detail/1')?.type).toBe('fields');
  });

  it('空规则列表返回 null', () => {
    expect(matchRule([], 'https://x.com/')).toBeNull();
  });

  it('只有兜底规则时始终命中兜底', () => {
    const r = parseParseRules([{ type: 'list', itemLinkSelector: 'a' }]);
    expect(matchRule(r, 'https://anything.com/')?.type).toBe('list');
  });
});

describe('validateParseRules — 配置校验', () => {
  it('空数组给出提示', () => {
    expect(validateParseRules([])).toEqual(['parseRules 为空数组（站点将无解析规则，快照只落库不抽取）']);
    expect(validateParseRules(null)).toHaveLength(1);
  });

  it('非法 type 报错', () => {
    const errors = validateParseRules([{ urlPattern: 'x', type: 'bogus' }]);
    expect(errors.some((e) => e.includes('.type 非法'))).toBe(true);
  });

  it('非法正则报错', () => {
    const errors = validateParseRules([{ urlPattern: 'a[broken', type: 'list', itemLinkSelector: 'a' }]);
    expect(errors.some((e) => e.includes('urlPattern 非法正则'))).toBe(true);
  });

  it('fields 类型缺字段报错', () => {
    const errors = validateParseRules([{ urlPattern: 'x', type: 'fields', fields: [] }]);
    expect(errors.some((e) => e.includes('fields 类型至少需要一个字段'))).toBe(true);
  });

  it('list 类型缺 itemLinkSelector 报错', () => {
    const errors = validateParseRules([{ urlPattern: 'x', type: 'list' }]);
    expect(errors.some((e) => e.includes('list 类型需要 itemLinkSelector'))).toBe(true);
  });

  it('合法配置通过校验', () => {
    const errors = validateParseRules([
      { urlPattern: 'list', type: 'list', itemLinkSelector: 'a[href]' },
      { urlPattern: 'detail', type: 'fields', fields: [{ name: 'title', selector: 'h1' }] },
    ]);
    expect(errors).toEqual([]);
  });
});
