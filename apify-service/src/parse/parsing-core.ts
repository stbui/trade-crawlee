/**
 * 离线解析抽取核心（模块 B）
 *
 * 从 scraper.service.ts 抽离的纯抽取函数（XPath 轻量解析器 + 正则 CSS 双引擎），
 * 与 scraper.service 行为保持一致（同一份实现，供离线解析层复用）。
 * scraper.service.ts 保持原样不动（兼容性红线：不修改现有模块行为）。
 */

// ==================== 类型 ====================

/** 字段抽取配置（解析层用，与 scraper.dtos.ExtractField 对齐） */
export interface ParseFieldLike {
  name: string;
  selector: string;        // CSS 选择器或 XPath
  engine?: 'css' | 'xpath'; // 显式指定引擎；缺省自动检测（/ 开头 → xpath）
  attribute?: string;      // text | html | href | src | attr:xxx
  type?: 'string' | 'number' | 'boolean' | 'date' | 'auto';
  defaultValue?: unknown;
}

// ==================== 工具 ====================

/** 转义正则特殊字符 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 判断选择器是否为 XPath 语法
 * XPath 选择器通常以 / 或 ./ 开头
 */
export function isXPathSelector(selector: string): boolean {
  const trimmed = selector.trim();
  return trimmed.startsWith('/') || trimmed.startsWith('./') ||
    trimmed.startsWith('(') || trimmed.includes('//');
}

// ==================== HTML DOM / XPath 引擎 ====================

/** HTML DOM 节点 */
interface DomNode {
  tagName: string;
  attrs: Record<string, string>;
  text: string;
  children: DomNode[];
  parent?: DomNode;
}

/** 解析后的 XPath 步骤 */
interface XPathStep {
  axis: 'child' | 'descendant' | 'self';
  tag: string;         // '*' 表示任意标签
  predicates: XPathPredicate[];
  isAttribute: boolean;
  attributeName: string;
  position: number;    // 0 表示无位置限制
}

/** XPath 谓词 */
interface XPathPredicate {
  type: 'attr_exists' | 'attr_equals' | 'attr_contains';
  attrName: string;
  value?: string;
}

/** 解析后的 XPath 表达式 */
interface XPathExpr {
  steps: XPathStep[];
  absolute: boolean;   // 是否以 / 开头（绝对路径）
}

/**
 * 解析 XPath 表达式为步骤数组
 * 支持：//tag /tag ./tag //tag[@attr] //tag[@attr="v"]
 *       //tag[contains(@attr,"v")] //tag[N] //tag/@attr text()
 */
function parseXPath(xpath: string): XPathExpr {
  const trimmed = xpath.trim();
  const absolute = trimmed.startsWith('/');
  const relative = trimmed.startsWith('./');
  let expr = trimmed;

  // 处理 @attr 结尾（属性提取）
  let attrName = '';
  const attrMatch = expr.match(/\/@([\w-]+)$/);
  if (attrMatch) {
    attrName = attrMatch[1];
    expr = expr.slice(0, attrMatch.index);
  } else if (expr.endsWith('/text()')) {
    attrName = 'text';
    expr = expr.slice(0, -7);
  }

  // 按 / 分割步骤（保留 // 作为 descendant 标记）
  const parts: string[] = [];
  // 绝对路径以 // 开头（如 //h1）→ 起始即 descendant 标记
  let i = relative ? 2 : absolute ? (expr.startsWith('//') ? 2 : 1) : 0;
  if (absolute && !relative && expr.startsWith('//')) parts.push('//');
  let current = '';
  while (i < expr.length) {
    if (expr[i] === '/' && i + 1 < expr.length && expr[i + 1] === '/') {
      if (current) parts.push(current);
      current = '';
      parts.push('//');
      i += 2;
    } else if (expr[i] === '/') {
      if (current) parts.push(current);
      current = '';
      i++;
    } else {
      current += expr[i];
      i++;
    }
  }
  if (current) parts.push(current);

  // 解析每个步骤
  const steps: XPathStep[] = [];
  let stepIdx = 0;
  for (const part of parts) {
    if (part === '//') {
      stepIdx++;
      continue;
    }

    const isDescendant = parts.indexOf(part) > 0 && parts[parts.indexOf(part) - 1] === '//';
    // '//' 标记不产生 step，故开头 // 时 isDescendant 已足够判断（steps.length 会误判）
    const axis: 'child' | 'descendant' = isDescendant ? 'descendant' : 'child';

    // 解析标签名
    let tag = '*';
    let predicates: XPathPredicate[] = [];
    let position = 0;
    let rest = part;

    // 提取标签名
    const tagMatch = rest.match(/^([\w*]+)/);
    if (tagMatch) {
      tag = tagMatch[1];
      rest = rest.slice(tagMatch[0].length);
    }

    // 解析谓词
    while (rest.length > 0) {
      // [N] 位置谓词
      const posMatch = rest.match(/^\[(\d+)\]/);
      if (posMatch) {
        position = parseInt(posMatch[1], 10);
        rest = rest.slice(posMatch[0].length);
        continue;
      }

      // [@attr] 存在性谓词
      const existsMatch = rest.match(/^\[@([\w-]+)\]/);
      if (existsMatch) {
        predicates.push({ type: 'attr_exists', attrName: existsMatch[1] });
        rest = rest.slice(existsMatch[0].length);
        continue;
      }

      // [@attr="value"] 等式谓词
      const eqMatch = rest.match(/^\[@([\w-]+)\s*=\s*"([^"]*)"\]/);
      if (eqMatch) {
        predicates.push({ type: 'attr_equals', attrName: eqMatch[1], value: eqMatch[2] });
        rest = rest.slice(eqMatch[0].length);
        continue;
      }

      // [contains(@attr, "value")] 包含谓词
      const containsMatch = rest.match(/^\[contains\s*\(\s*@([\w-]+)\s*,\s*"([^"]*)"\s*\)\]/);
      if (containsMatch) {
        predicates.push({ type: 'attr_contains', attrName: containsMatch[1], value: containsMatch[2] });
        rest = rest.slice(containsMatch[0].length);
        continue;
      }

      break;
    }

    steps.push({
      axis,
      tag,
      predicates,
      isAttribute: false,
      attributeName: '',
      position,
    });
    stepIdx++;
  }

  // 如果最后一步提取属性
  if (attrName) {
    const lastStep = steps[steps.length - 1];
    if (lastStep) {
      lastStep.isAttribute = true;
      lastStep.attributeName = attrName;
    }
  }

  return { steps, absolute };
}

/**
 * 从 HTML 字符串解析为 DOM 树（轻量实现，仅支持 XPath 所需基本结构）
 */
/** 追加文本：node.text 保持聚合（XPath text() 兼容），children 按原序记录（序列化保序） */
function appendText(node: DomNode, text: string) {
  node.text += text;
  node.children.push({ tagName: '#text', attrs: {}, text, children: [] });
}

function parseHtmlToDom(html: string): DomNode {
  const root: DomNode = { tagName: '#root', attrs: {}, text: '', children: [] };
  const stack: DomNode[] = [root];
  let i = 0;

  const selfClosing = new Set([
    'br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base',
    'col', 'embed', 'source', 'track', 'wbr', '!doctype', '!--',
  ]);

  while (i < html.length) {
    const tagStart = html.indexOf('<', i);
    if (tagStart === -1) {
      const text = html.slice(i).trim();
      if (text && stack.length > 0) appendText(stack[stack.length - 1], text);
      break;
    }

    if (tagStart > i) {
      const text = html.slice(i, tagStart).trim();
      if (text && stack.length > 0) appendText(stack[stack.length - 1], text + ' ');
    }

    if (html.startsWith('<!--', tagStart)) {
      const commentEnd = html.indexOf('-->', tagStart + 4);
      i = commentEnd !== -1 ? commentEnd + 3 : tagStart + 4;
      continue;
    }

    if (html.startsWith('<!', tagStart) && !html.startsWith('<!-', tagStart)) {
      const doctypeEnd = html.indexOf('>', tagStart);
      i = doctypeEnd !== -1 ? doctypeEnd + 1 : tagStart + 1;
      continue;
    }

    if (tagStart + 1 < html.length && html[tagStart + 1] === '/') {
      const closeEnd = html.indexOf('>', tagStart + 2);
      const tagName = html.slice(tagStart + 2, closeEnd !== -1 ? closeEnd : undefined).trim().split(/\s+/)[0].toLowerCase();
      while (stack.length > 0) {
        const top = stack.pop()!;
        if (top.tagName === tagName || top.tagName === '#root') break;
      }
      i = closeEnd !== -1 ? closeEnd + 1 : tagStart + 2;
      continue;
    }

    const tagEnd = html.indexOf('>', tagStart + 1);
    if (tagEnd === -1) break;

    const tagContent = html.slice(tagStart + 1, tagEnd).trim();
    const tagParts = tagContent.split(/\s+/);
    const tagName = tagParts[0].toLowerCase();

    if (tagName.startsWith('!')) {
      i = tagEnd + 1;
      continue;
    }

    const attrs: Record<string, string> = {};
    const attrRegex = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(tagParts.slice(1).join(' '))) !== null) {
      attrs[attrMatch[1]] = attrMatch[2] || attrMatch[3] || attrMatch[4] || '';
    }

    const isSelfClosing = selfClosing.has(tagName) || tagContent.endsWith('/');
    const node: DomNode = {
      tagName,
      attrs,
      text: '',
      children: [],
      parent: stack[stack.length - 1],
    };

    if (stack.length > 0) stack[stack.length - 1].children.push(node);
    if (!isSelfClosing) stack.push(node);
    i = tagEnd + 1;
  }

  return root;
}

/** 在 DOM 树中查找匹配 XPath 的节点 */
function queryXPath(root: DomNode, steps: XPathStep[]): DomNode[] {
  if (steps.length === 0) return [root];

  let currentNodes: DomNode[] = [root];

  for (const step of steps) {
    const nextNodes: DomNode[] = [];

    for (const node of currentNodes) {
      const candidates = step.axis === 'descendant' ? getAllDescendants(node) : node.children;
      for (const candidate of candidates) {
        if (step.tag !== '*' && candidate.tagName !== step.tag) continue;
        if (!matchPredicates(candidate, step.predicates)) continue;
        nextNodes.push(candidate);
      }
    }

    currentNodes = step.position > 0
      ? nextNodes.filter((_, idx) => idx + 1 === step.position)
      : nextNodes;

    if (step.isAttribute) return currentNodes;
  }

  return currentNodes;
}

/** 获取节点的所有后代 */
function getAllDescendants(node: DomNode): DomNode[] {
  const result: DomNode[] = [];
  for (const child of node.children) {
    result.push(child);
    result.push(...getAllDescendants(child));
  }
  return result;
}

/** 匹配谓词 */
function matchPredicates(node: DomNode, predicates: XPathPredicate[]): boolean {
  for (const p of predicates) {
    switch (p.type) {
      case 'attr_exists':
        if (node.attrs[p.attrName] === undefined) return false;
        break;
      case 'attr_equals':
        if (node.attrs[p.attrName!] !== p.value) return false;
        break;
      case 'attr_contains':
        if (!node.attrs[p.attrName!] || !node.attrs[p.attrName!].includes(p.value || '')) return false;
        break;
    }
  }
  return true;
}

/** 从 XPath 结果提取值 */
function extractXpathValue(nodes: DomNode[], step: XPathStep): string[] {
  const results: string[] = [];
  for (const node of nodes) {
    if (step.isAttribute) {
      if (step.attributeName === 'text' || step.attributeName === 'text()') {
        results.push(node.text.trim());
      } else {
        results.push(node.attrs[step.attributeName] || '');
      }
    } else {
      results.push(node.text.trim());
    }
  }
  return results.filter(Boolean);
}

/** 序列化节点为 HTML（列表项内 CSS 提取用） */
function serializeNode(node: DomNode): string {
  // #text 节点：纯文本子节点（parseHtmlToDom 按原序插入，保证混合内容顺序）
  if (node.tagName === '#text') return node.text;
  const attrs = Object.entries(node.attrs)
    .map(([k, v]) => (v ? ` ${k}="${v.replace(/"/g, '&quot;')}"` : ` ${k}`))
    .join('');
  if (node.children.length === 0) return `<${node.tagName}${attrs}>${node.text}</${node.tagName}>`;
  return `<${node.tagName}${attrs}>${node.children.map(serializeNode).join('')}</${node.tagName}>`;
}

/**
 * XPath 提取入口 — 从 HTML 中按 XPath 提取数据
 * 非 XPath 时回退 CSS 提取
 */
function extractXpath(html: string, xpath: string, attribute?: string): string[] {
  try {
    if (!isXPathSelector(xpath)) {
      return extractHtmlElements(html, xpath, attribute);
    }

    const dom = parseHtmlToDom(html);
    const expr = parseXPath(xpath);

    if (attribute && attribute !== 'text' && expr.steps.length > 0) {
      const lastStep = expr.steps[expr.steps.length - 1];
      lastStep.isAttribute = true;
      lastStep.attributeName = attribute.startsWith('attr:') ? attribute.slice(5) : attribute;
    }

    const matched = queryXPath(dom, expr.steps);
    const lastStep = expr.steps[expr.steps.length - 1];
    if (lastStep && matched.length > 0) {
      return extractXpathValue(matched, lastStep);
    }
    return matched.map((n) => n.text.trim()).filter(Boolean);
  } catch {
    return extractHtmlElements(html, xpath, attribute);
  }
}

/** XPath 列表提取 — 定位每个重复项 + 子字段提取 */
function extractXpathList(
  html: string,
  itemXpath: string,
  fields: ParseFieldLike[],
): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  try {
    const dom = parseHtmlToDom(html);
    const expr = parseXPath(itemXpath);
    const items = queryXPath(dom, expr.steps);

    for (const item of items) {
      const record: Record<string, unknown> = {};
      for (const field of fields) {
        if (isXPathSelector(field.selector)) {
          const fieldExpr = parseXPath(field.selector);
          const matched = queryXPath(item, fieldExpr.steps);
          if (matched.length > 0) {
            const lastStep = fieldExpr.steps[fieldExpr.steps.length - 1];
            if (lastStep && lastStep.isAttribute) {
              if (lastStep.attributeName === 'text' || lastStep.attributeName === 'text()') {
                record[field.name] = matched[0].text.trim() || (field.defaultValue as string ?? null);
              } else {
                record[field.name] = matched[0].attrs[lastStep.attributeName] || (field.defaultValue as string ?? null);
              }
            } else {
              record[field.name] = matched[0].text.trim() || (field.defaultValue as string ?? null);
            }
          } else {
            record[field.name] = field.defaultValue ?? null;
          }
        } else {
          const itemHtml = serializeNode(item);
          const attr = field.attribute || 'text';
          if (attr === 'html') {
            record[field.name] = itemHtml;
          } else {
            const values = extractHtmlElements(itemHtml, field.selector, attr);
            record[field.name] = values[0] || (field.defaultValue as string ?? null);
          }
        }
      }
      if (Object.values(record).some((v) => v !== null)) {
        results.push(record);
      }
    }
  } catch {
    // XPath 解析失败返回空
  }
  return results;
}

// ==================== CSS 提取（正则引擎，与 scraper 一致） ====================

/** 构建简化 CSS 选择器的正则模式 */
function buildSelectorPattern(selector: string): string {
  let tag = '';
  const classNames: string[] = [];
  let id = '';
  const attrs: { name: string; value?: string }[] = [];

  const tagMatch = selector.match(/^([a-zA-Z0-9*]+)/);
  tag = tagMatch ? tagMatch[1] : '*';

  const classRegex = /\.([a-zA-Z0-9_-]+)/g;
  let cm;
  while ((cm = classRegex.exec(selector)) !== null) classNames.push(cm[1]);

  const idMatch = selector.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch) id = idMatch[1];

  const attrRegex = /\[([a-zA-Z0-9_-]+)(?:=["']?([^"'\]]*)["']?)?\]/g;
  let am;
  while ((am = attrRegex.exec(selector)) !== null) {
    attrs.push({ name: am[1], value: am[2] || undefined });
  }

  const tagPattern = tag === '*' ? '[a-zA-Z0-9]+' : escapeRegex(tag);
  // lookahead 必须位于 [^>]* 之前：谓词断言从标签名后即可查看全部属性，
  // 放在 [^>]* 之后会因贪婪消费导致断言永远失败（属性已被吞掉）
  let pattern = `<${tagPattern}`;
  for (const cls of classNames) pattern += `(?=[^>]*\\b${escapeRegex(cls)}\\b)`;
  if (id) pattern += `(?=[^>]*\\s+id\\s*=\\s*["']${escapeRegex(id)}["'])`;
  for (const attr of attrs) {
    if (attr.value !== undefined) {
      pattern += `(?=[^>]*\\s+${escapeRegex(attr.name)}\\s*=\\s*["']${escapeRegex(attr.value)}["'])`;
    } else {
      pattern += `(?=[^>]*\\s+${escapeRegex(attr.name)}(?:\\s|\\=|>))`;
    }
  }

  if (tag === 'br' || tag === 'img' || tag === 'input') {
    pattern += '[^>]*>';
  } else {
    // 内容可能含子标签（如 <h1><font>…</font>标题</h1>），[^<]* 会在第一个 < 处截断
    pattern += `[^>]*>((?:(?!<\\/${tagPattern}>)[\\s\\S])*)<\\/${tagPattern}>`;
  }
  return pattern;
}

/**
 * 从 HTML 中提取元素的文本或属性值（自动检测 XPath / CSS）
 */
export function extractHtmlElements(
  html: string,
  selector: string,
  attribute?: string,
): string[] {
  if (isXPathSelector(selector)) {
    return extractXpath(html, selector, attribute);
  }

  const results: string[] = [];
  try {
    const parts = selector.trim().split(/\s+/);
    const lastPart = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    const pattern = buildSelectorPattern(lastPart);
    const regex = new RegExp(pattern, 'gi');
    let match: RegExpExecArray | null;

    if (attribute && attribute !== 'text') {
      if (attribute.startsWith('attr:')) {
        const attrName = attribute.slice(5);
        const attrRegex = new RegExp(`<[^>]*${escapeRegex(attrName)}\\s*=\\s*["']([^"']*)["']`, 'gi');
        while ((match = attrRegex.exec(html)) !== null) results.push(match[1]);
      } else {
        const attrRegex = new RegExp(`${escapeRegex(attribute)}\\s*=\\s*["']([^"']*)["']`, 'gi');
        while ((match = attrRegex.exec(html)) !== null) results.push(match[1]);
      }
    } else {
      while ((match = regex.exec(html)) !== null) {
        // text 语义：内容可能含子标签（<font>…</font>），取纯文本
        const text = (match[1] || match[2] || '').replace(/<[^>]+>/g, '');
        results.push(text.trim());
      }
    }
  } catch {
    // 正则解析失败返回空
  }
  return results;
}

/** 构建列表项块的正则模式 */
function buildItemBlockPattern(selector: string): string {
  const cleanSelector = selector.trim();
  let tag = 'div';
  const classNames: string[] = [];

  const tagMatch = cleanSelector.match(/^([a-zA-Z0-9]+)/);
  if (tagMatch) tag = tagMatch[1];

  const classRegex = /\.([a-zA-Z0-9_-]+)/g;
  let cm;
  while ((cm = classRegex.exec(cleanSelector)) !== null) classNames.push(cm[1]);

  let pattern = `<${escapeRegex(tag)}`;
  for (const cls of classNames) pattern += `(?=[^>]*\\b${escapeRegex(cls)}\\b)`;
  // [\s\S] 而非 .|\n：. 不匹配 \r（CRLF 换行快照会导致块提取整体失败）
  pattern += `[^>]*>((?:(?!<\\/${escapeRegex(tag)}>)[\\s\\S])*)<\\/${escapeRegex(tag)}>`;
  return pattern;
}

/**
 * 从 HTML 中提取列表项（自动检测 XPath / CSS）
 */
export function extractHtmlList(
  html: string,
  itemSelector: string,
  fields: ParseFieldLike[],
): Record<string, unknown>[] {
  if (isXPathSelector(itemSelector)) {
    return extractXpathList(html, itemSelector, fields);
  }

  const results: Record<string, unknown>[] = [];
  try {
    const itemRegex = new RegExp(buildItemBlockPattern(itemSelector), 'gi');
    let itemMatch: RegExpExecArray | null;
    while ((itemMatch = itemRegex.exec(html)) !== null) {
      const itemHtml = itemMatch[1] || itemMatch[0];
      const item: Record<string, unknown> = {};
      for (const field of fields) {
        if (field.attribute && field.attribute !== 'text') {
          const values = extractHtmlElements(itemHtml, field.selector, field.attribute);
          item[field.name] = values[0] || field.defaultValue || null;
        } else {
          const values = extractHtmlElements(itemHtml, field.selector, 'text');
          item[field.name] = values[0] || field.defaultValue || null;
        }
      }
      if (Object.keys(item).some((k) => item[k] !== null)) results.push(item);
    }
  } catch {
    // 解析失败返回空
  }
  return results;
}

// ==================== 公共 API ====================

/** 类型转换（与 scraper castField 对齐） */
export function castField(
  v: unknown,
  field: { type?: string; defaultValue?: unknown },
): unknown {
  if (v === null || v === undefined || v === '') return field.defaultValue ?? null;
  switch (field.type) {
    case 'number':
      return Number(v) || 0;
    case 'boolean':
      return v === true || v === 'true' || v === '1';
    case 'date':
      return String(v);
    case 'string':
    default:
      return String(v);
  }
}

/**
 * 定位首个匹配 CSS 选择器的 DOM 节点（支持 tag/class/id/属性，层叠式）
 * DOM 定位天然处理嵌套标签，弥补正则块匹配截断在首个闭合标签的问题
 */
function findFirstCssNode(root: DomNode, selector: string): DomNode | null {
  const clean = selector.trim();
  const tagMatch = clean.match(/^([a-zA-Z0-9*]+)/);
  const tag = tagMatch ? tagMatch[1] : '*';
  const classes = new Set<string>();
  const classRegex = /\.([a-zA-Z0-9_-]+)/g;
  let cm;
  while ((cm = classRegex.exec(clean)) !== null) classes.add(cm[1]);
  const idMatch = clean.match(/#([a-zA-Z0-9_-]+)/);
  const id = idMatch ? idMatch[1] : '';
  const attrs: { name: string; value?: string }[] = [];
  const attrRegex = /\[([a-zA-Z0-9_-]+)(?:=["']?([^"'\]]*)["']?)?\]/g;
  let am;
  while ((am = attrRegex.exec(clean)) !== null) {
    attrs.push({ name: am[1], value: am[2] || undefined });
  }

  const matches = (node: DomNode): boolean => {
    if (tag !== '*' && node.tagName !== tag) return false;
    if (id && node.attrs.id !== id) return false;
    for (const cls of classes) {
      if (!(` ${node.attrs.class || ''} `.includes(` ${cls} `))) return false;
    }
    for (const a of attrs) {
      if (a.value !== undefined ? node.attrs[a.name] !== a.value : node.attrs[a.name] === undefined) {
        return false;
      }
    }
    return true;
  };

  const stack = [...root.children];
  while (stack.length) {
    const node = stack.shift()!;
    if (matches(node)) return node;
    stack.unshift(...node.children);
  }
  return null;
}

/**
 * 从 HTML 中提取单个字段值（含类型转换与默认值） */
export function extractFieldValue(html: string, field: ParseFieldLike): unknown {
  let raw: string | null = null;
  const attribute = field.attribute || 'text';

  if (field.engine === 'css') {
    const values = extractHtmlElements(html, field.selector, attribute);
    raw = values[0] ?? null;
  } else if (field.engine === 'xpath') {
    const values = extractHtmlElements(html, field.selector, attribute);
    raw = values[0] ?? null;
  } else if (attribute === 'html') {
    // 整块 HTML（XPath 或 CSS 定位后取块）
    if (isXPathSelector(field.selector)) {
      try {
        const dom = parseHtmlToDom(html);
        const expr = parseXPath(field.selector);
        const matched = queryXPath(dom, expr.steps);
        raw = matched.length ? serializeNode(matched[0]) : null;
      } catch {
        raw = null;
      }
    } else {
      // CSS 取块：DOM 定位（支持嵌套 div + CRLF），失败回退正则
      try {
        const dom = parseHtmlToDom(html);
        const node = findFirstCssNode(dom, field.selector);
        raw = node ? serializeNode(node) : null;
      } catch {
        try {
          const blockRegex = new RegExp(buildItemBlockPattern(field.selector), 'gi');
          const m = blockRegex.exec(html);
          raw = m ? m[1] || m[0] : null;
        } catch {
          raw = null;
        }
      }
    }
  } else {
    const values = extractHtmlElements(html, field.selector, attribute);
    raw = values[0] ?? null;
  }

  return castField(raw, field);
}

/** 从 HTML 中提取一组字段 */
export function extractFieldsFromHtml(
  html: string,
  fields: ParseFieldLike[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const field of fields) {
    result[field.name] = extractFieldValue(html, field);
  }
  return result;
}

/** 提取某选择器命中的所有值（列表页链接提取用） */
export function extractAll(html: string, selector: string, attribute?: string): string[] {
  return extractHtmlElements(html, selector, attribute);
}
