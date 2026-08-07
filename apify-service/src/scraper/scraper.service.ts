/**
 * 通用采集引擎 — 核心服务
 *
 * 职责：根据 ScraperConfig 配置执行通用采集，支持三种模式：
 * - http: 调用 HTTP API，JSONPath 提取数据
 * - html: 获取 HTML 页面，CSS 选择器提取数据
 * - browser: 浏览器自动化（基础步骤式操作）
 *
 * 设计目标：
 * - 无需自定义代码，配置驱动
 * - 完整日志记录
 * - 自动翻页
 * - 容错重试
 * - 推送数据到 Dataset
 */

import { Injectable, Logger } from '@nestjs/common';
import { safeJson } from '../common/utils';
import type {
  ScraperConfig,
  ScraperResult,
  HttpRequestConfig,
  ExtractionConfig,
  PaginationConfig,
  ExtractField,
  KvPair,
  AntiCrawlConfig,
  LoginConfig,
  BrowserStep,
} from './scraper.dtos';

// ==================== JSONPath 简易实现 ====================

/**
 * 简易 JSONPath 取值函数
 * 支持 $.data.items, $[0].name, data.items 等常用路径
 */
function resolveJsonPath(obj: unknown, path: string): unknown {
  if (!path || obj === null || obj === undefined) return undefined;

  // 去掉前导 $.
  const cleanPath = path.replace(/^\$\.?/, '');
  if (!cleanPath) return obj;

  const parts = cleanPath.split('.');
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) return undefined;

    // 处理数组索引 $[0] 或 data[0]
    const arrMatch = part.match(/^(\w+)?\[(\d+)\]$/);
    if (arrMatch) {
      const [, key, indexStr] = arrMatch;
      const idx = parseInt(indexStr, 10);
      if (key) {
        current = (current as Record<string, unknown>)[key];
      }
      if (Array.isArray(current)) {
        current = current[idx];
      } else {
        return undefined;
      }
    } else if (Array.isArray(current)) {
      // 如果当前是数组但路径是属性，尝试映射
      return undefined;
    } else {
      current = (current as Record<string, unknown>)[part];
    }
  }

  return current;
}

/**
 * 根据 JSONPath 提取一个值，并尝试类型转换
 */
function extractValue(
  obj: unknown,
  field: ExtractField,
): unknown {
  let raw: unknown;

  if (field.selector) {
    if (field.selector.startsWith('$') || field.selector.includes('.')) {
      raw = resolveJsonPath(obj, field.selector);
    } else {
      raw = (obj as Record<string, unknown>)[field.selector];
    }
  } else {
    raw = undefined;
  }

  if (raw === undefined || raw === null) {
    return field.defaultValue ?? null;
  }

  // 类型转换
  switch (field.type) {
    case 'number':
      return Number(raw) || 0;
    case 'boolean':
      return raw === true || raw === 'true' || raw === '1' || raw === 1;
    case 'date':
      return String(raw);
    case 'string':
    default:
      return String(raw);
  }
}

/**
 * 从对象中提取所有配置的字段
 */
function extractFields(
  item: unknown,
  fields: ExtractField[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const field of fields) {
    result[field.name] = extractValue(item, field);
  }
  return result;
}

// ==================== HTML/CSS 简易解析 ====================

/**
 * 从 HTML 中提取元素的文本或属性值（自动检测 XPath / CSS 选择器）
 * @param html HTML 字符串
 * @param selector CSS 选择器（简化版，支持 tag, .class, #id, [attr]）或 XPath
 * @param attribute 要提取的属性
 */
function extractHtmlElements(
  html: string,
  selector: string,
  attribute?: string,
): string[] {
  // 检测 XPath 选择器
  if (isXPathSelector(selector)) {
    return extractXpath(html, selector, attribute);
  }

  const results: string[] = [];

  try {
    // 简化版 CSS 选择器 → 正则
    let pattern = '';

    // 按空格分割选择器（后代选择器简化处理）
    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      // 多级选择器，仅匹配最后一级并检查包含关系
      const lastPart = parts[parts.length - 1];
      pattern = buildSelectorPattern(lastPart);
    } else {
      pattern = buildSelectorPattern(parts[0]);
    }

    const regex = new RegExp(pattern, 'gi');
    let match: RegExpExecArray | null;

    if (attribute && attribute !== 'text') {
      if (attribute.startsWith('attr:')) {
        const attrName = attribute.slice(5);
        const attrRegex = new RegExp(`<[^>]*${escapeRegex(attrName)}\\s*=\\s*["']([^"']*)["']`, 'gi');
        while ((match = attrRegex.exec(html)) !== null) {
          results.push(match[1]);
        }
      } else {
        // 特定属性如 href, src
        const attrRegex = new RegExp(`${escapeRegex(attribute)}\\s*=\\s*["']([^"']*)["']`, 'gi');
        while ((match = attrRegex.exec(html)) !== null) {
          results.push(match[1]);
        }
      }
    } else {
      // 提取文本内容
      while ((match = regex.exec(html)) !== null) {
        const text = match[1] || match[2] || '';
        results.push(text.trim());
      }
    }
  } catch {
    // 正则解析失败时返回空
  }

  return results;
}

/** 构建简化 CSS 选择器的正则模式 */
function buildSelectorPattern(selector: string): string {
  let tag = '';
  let classNames: string[] = [];
  let id = '';
  let attrs: { name: string; value?: string }[] = [];

  // 解析标签名
  const tagMatch = selector.match(/^([a-zA-Z0-9*]+)/);
  if (tagMatch) {
    tag = tagMatch[1];
  } else {
    tag = '*';
  }

  // 解析 .class
  const classRegex = /\.([a-zA-Z0-9_-]+)/g;
  let cm;
  while ((cm = classRegex.exec(selector)) !== null) {
    classNames.push(cm[1]);
  }

  // 解析 #id
  const idMatch = selector.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    id = idMatch[1];
  }

  // 解析 [attr] 和 [attr=value]
  const attrRegex = /\[([a-zA-Z0-9_-]+)(?:=["']?([^"'\]]*)["']?)?\]/g;
  let am;
  while ((am = attrRegex.exec(selector)) !== null) {
    attrs.push({ name: am[1], value: am[2] || undefined });
  }

  // 构建正则
  let tagPattern = tag === '*' ? '[a-zA-Z0-9]+' : escapeRegex(tag);
  let pattern = `<${tagPattern}[^>]*`;
  // 要求包含所有 class
  for (const cls of classNames) {
    pattern += `(?=[^>]*\\b${escapeRegex(cls)}\\b)`;
  }
  if (id) {
    pattern += `(?=[^>]*\\s+id\\s*=\\s*["']${escapeRegex(id)}["'])`;
  }
  for (const attr of attrs) {
    if (attr.value !== undefined) {
      pattern += `(?=[^>]*\\s+${escapeRegex(attr.name)}\\s*=\\s*["']${escapeRegex(attr.value)}["'])`;
    } else {
      pattern += `(?=[^>]*\\s+${escapeRegex(attr.name)}(?:\\s|\\=|>))`;
    }
  }

  // 提取标签内文本或 innerHTML
  if (tag === 'br' || tag === 'img' || tag === 'input') {
    pattern += '>';
  } else {
    pattern += `>([^<]*)<\\/${tagPattern}>`;
  }

  return pattern;
}

/** 转义正则特殊字符 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 从 HTML 中提取列表项（自动检测 XPath / CSS 选择器）
 */
function extractHtmlList(
  html: string,
  itemSelector: string,
  fields: ExtractField[],
): Record<string, unknown>[] {
  // 检测 XPath 选择器
  if (isXPathSelector(itemSelector)) {
    return extractXpathList(html, itemSelector, fields);
  }

  const results: Record<string, unknown>[] = [];

  try {
    // 用正则定位每个列表项块
    const itemPattern = buildItemBlockPattern(itemSelector);
    const itemRegex = new RegExp(itemPattern, 'gi');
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

      if (Object.keys(item).some((k) => item[k] !== null)) {
        results.push(item);
      }
    }
  } catch {
    // 解析失败返回空
  }

  return results;
}

/** 构建列表项块的正则模式 */
function buildItemBlockPattern(selector: string): string {
  const cleanSelector = selector.trim();
  let tag = 'div';
  let classNames: string[] = [];

  const tagMatch = cleanSelector.match(/^([a-zA-Z0-9]+)/);
  if (tagMatch) tag = tagMatch[1];

  const classRegex = /\.([a-zA-Z0-9_-]+)/g;
  let cm;
  while ((cm = classRegex.exec(cleanSelector)) !== null) {
    classNames.push(cm[1]);
  }

  let pattern = `<${escapeRegex(tag)}[^>]*`;
  for (const cls of classNames) {
    pattern += `(?=[^>]*\\b${escapeRegex(cls)}\\b)`;
  }
  pattern += `>((?:(?!<\\/${escapeRegex(tag)}>)[\\s\\S])*)<\\/${escapeRegex(tag)}>`;

  return pattern;
}

// ==================== XPath 解析引擎 ====================

/**
 * 轻量级 XPath 解析器
 *
 * 支持语法：
 * - //tag           — 任意深度的 tag 元素
 * - /tag            — 直接子元素
 * - ./tag           — 相对路径子元素
 * - //tag[@attr]    — 有属性的元素
 * - //tag[@attr="v"]— 属性等于值的元素
 * - //tag[contains(@attr,"v")] — 属性包含值的元素
 * - //tag[N]        — 第 N 个元素（1-based）
 * - //tag/@attr     — 提取属性值
 * - text()          — 提取文本节点
 * - //*             — 所有元素
 * - //*[@attr]      — 有特定属性的任意元素
 * - /tag1/tag2      — 路径层级组合
 * - //tag1//tag2    — 跨层级组合
 */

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
 */
function parseXPath(xpath: string): XPathExpr {
  const trimmed = xpath.trim();
  const absolute = trimmed.startsWith('/');
  const relative = trimmed.startsWith('./');
  let expr = trimmed;

  // 处理 text() 特殊函数
  const isTextFunc = expr.endsWith('text()');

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
  let i = relative ? 2 : absolute ? 1 : 0;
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
  for (const part of parts) {
    if (part === '//') {
      // 连续 // 标记，下一个步骤会处理
      continue;
    }

    const axis: 'child' | 'descendant' = steps.length > 0 && parts[steps.length * 2 - 1] === '//' ? 'descendant' : 'child';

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
 * 从 HTML 字符串解析为 DOM 树
 * 轻量实现，仅支持 XPath 所需的基本结构
 */
function parseHtmlToDom(html: string): DomNode {
  const root: DomNode = {
    tagName: '#root',
    attrs: {},
    text: '',
    children: [],
  };

  const stack: DomNode[] = [root];
  let i = 0;

  // 自闭合标签
  const selfClosing = new Set([
    'br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base',
    'col', 'embed', 'source', 'track', 'wbr', '!doctype', '!--',
  ]);

  while (i < html.length) {
    // 查找下一个 <
    const tagStart = html.indexOf('<', i);
    if (tagStart === -1) {
      // 剩余文本
      const text = html.slice(i).trim();
      if (text && stack.length > 0) {
        const parent = stack[stack.length - 1];
        parent.text += text;
      }
      break;
    }

    // 标签前的文本
    if (tagStart > i) {
      const text = html.slice(i, tagStart).trim();
      if (text && stack.length > 0) {
        const parent = stack[stack.length - 1];
        parent.text += text + ' ';
      }
    }

    // 检查注释
    if (html.startsWith('<!--', tagStart)) {
      const commentEnd = html.indexOf('-->', tagStart + 4);
      i = commentEnd !== -1 ? commentEnd + 3 : tagStart + 4;
      continue;
    }

    // 检查 DOCTYPE
    if (html.startsWith('<!', tagStart) && !html.startsWith('<!-', tagStart)) {
      const doctypeEnd = html.indexOf('>', tagStart);
      i = doctypeEnd !== -1 ? doctypeEnd + 1 : tagStart + 1;
      continue;
    }

    // 检查闭合标签 </
    if (tagStart + 1 < html.length && html[tagStart + 1] === '/') {
      const closeEnd = html.indexOf('>', tagStart + 2);
      const tagName = html.slice(tagStart + 2, closeEnd !== -1 ? closeEnd : undefined).trim().split(/\s+/)[0].toLowerCase();

      // 弹出栈直到找到匹配的开启标签
      while (stack.length > 0) {
        const top = stack.pop()!;
        if (top.tagName === tagName || top.tagName === '#root') break;
      }
      i = closeEnd !== -1 ? closeEnd + 1 : tagStart + 2;
      continue;
    }

    // 检查开启标签或自闭合标签
    const tagEnd = html.indexOf('>', tagStart + 1);
    if (tagEnd === -1) break;

    const tagContent = html.slice(tagStart + 1, tagEnd).trim();
    const tagParts = tagContent.split(/\s+/);
    let tagName = tagParts[0].toLowerCase();

    // 处理 !DOCTYPE
    if (tagName.startsWith('!')) {
      i = tagEnd + 1;
      continue;
    }

    // 解析属性
    const attrs: Record<string, string> = {};
    const attrRegex = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(tagParts.slice(1).join(' '))) !== null) {
      attrs[attrMatch[1]] = attrMatch[2] || attrMatch[3] || attrMatch[4] || '';
    }

    // 判断是否自闭合
    const isSelfClosing = selfClosing.has(tagName) || tagContent.endsWith('/');

    const node: DomNode = {
      tagName,
      attrs,
      text: '',
      children: [],
      parent: stack[stack.length - 1],
    };

    if (stack.length > 0) {
      const parent = stack[stack.length - 1];
      parent.children.push(node);
    }

    if (!isSelfClosing) {
      stack.push(node);
    }

    i = tagEnd + 1;
  }

  return root;
}

/**
 * 在 DOM 树中查找匹配 XPath 的节点
 */
function queryXPath(root: DomNode, steps: XPathStep[]): DomNode[] {
  if (steps.length === 0) return [root];

  let currentNodes: DomNode[] = [root];

  for (const step of steps) {
    const nextNodes: DomNode[] = [];

    for (const node of currentNodes) {
      const candidates = step.axis === 'descendant'
        ? getAllDescendants(node)
        : node.children;

      for (const candidate of candidates) {
        // 标签名匹配（* 匹配任意）
        if (step.tag !== '*' && candidate.tagName !== step.tag) continue;

        // 谓词匹配
        if (!matchPredicates(candidate, step.predicates)) continue;

        nextNodes.push(candidate);
      }
    }

    // 位置过滤
    if (step.position > 0) {
      currentNodes = nextNodes.filter((_, idx) => idx + 1 === step.position);
    } else {
      currentNodes = nextNodes;
    }

    // 如果是属性提取，返回文本结果
    if (step.isAttribute) {
      return currentNodes;
    }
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

/**
 * 从 XPath 结果提取值
 */
function extractXpathValue(
  nodes: DomNode[],
  step: XPathStep,
): string[] {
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

/**
 * 判断选择器是否为 XPath 语法
 * XPath 选择器通常以 / 或 ./ 开头
 */
function isXPathSelector(selector: string): boolean {
  const trimmed = selector.trim();
  return trimmed.startsWith('/') || trimmed.startsWith('./') ||
    trimmed.startsWith('(') || trimmed.includes('//');
}

/**
 * XPath 提取入口 — 从 HTML 中按 XPath 提取数据
 */
function extractXpath(
  html: string,
  xpath: string,
  attribute?: string,
): string[] {
  try {
    if (!isXPathSelector(xpath)) {
      // 不是 XPath，回退到 CSS 选择器
      return extractHtmlElements(html, xpath, attribute);
    }

    const dom = parseHtmlToDom(html);
    const expr = parseXPath(xpath);

    // 如果是属性提取，在最后一步设置
    if (attribute && attribute !== 'text' && expr.steps.length > 0) {
      const lastStep = expr.steps[expr.steps.length - 1];
      lastStep.isAttribute = true;
      if (attribute.startsWith('attr:')) {
        lastStep.attributeName = attribute.slice(5);
      } else {
        lastStep.attributeName = attribute;
      }
    }

    const matched = queryXPath(dom, expr.steps);
    const lastStep = expr.steps[expr.steps.length - 1];
    if (lastStep && matched.length > 0) {
      return extractXpathValue(matched, lastStep);
    }

    // 没有最后一个步骤（空路径），返回匹配节点的文本
    return matched.map(n => n.text.trim()).filter(Boolean);
  } catch {
    // XPath 解析失败，回退到 CSS
    return extractHtmlElements(html, xpath, attribute);
  }
}

/**
 * XPath 列表提取 — 定位每个重复项 + 子字段提取
 */
function extractXpathList(
  html: string,
  itemXpath: string,
  fields: ExtractField[],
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
          // XPath 字段 — 在 item 子树内查询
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
          // CSS 选择器字段 — 将 item 的 HTML 传给 CSS 提取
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
      if (Object.values(record).some(v => v !== null)) {
        results.push(record);
      }
    }
  } catch {
    // XPath 解析失败返回空
  }

  return results;
}

/** 将 DOM 节点序列化为 HTML 字符串（用于子字段 CSS 提取） */
function serializeNode(node: DomNode): string {
  const attrs = Object.entries(node.attrs)
    .map(([k, v]) => v ? ` ${k}="${v}"` : ` ${k}`)
    .join('');
  let html = `<${node.tagName}${attrs}>`;
  for (const child of node.children) {
    html += serializeNode(child);
  }
  html += node.text;
  html += `</${node.tagName}>`;
  return html;
}

// ==================== 采集引擎主服务 ====================

@Injectable()
export class ScraperService {
  private readonly logger = new Logger(ScraperService.name);

  // ===== 反反爬状态 =====
  /** Cookie 存储（域名 → cookie 字符串） */
  private cookieJar = new Map<string, string>();
  /** UA 轮换索引 */
  private uaIndex = 0;
  /** 上一次请求 URL（自动 Referer） */
  private lastReferer = '';
  /** 是否已执行登录 */
  private loggedIn = false;

  /**
   * 执行通用采集
   *
   * @param config 采集配置
   * @param options 运行时选项
   * @returns 采集结果
   */
  async execute(
    config: ScraperConfig,
    options: {
      onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void>;
      onData: (item: Record<string, unknown>) => Promise<void>;
      onProgress?: (itemsCount: number, pagesCount: number) => void;
      abortSignal?: AbortSignal;
      onScreenshot?: (buffer: Buffer, meta?: Record<string, unknown>) => Promise<void>;
    },
  ): Promise<ScraperResult> {
    const startTime = Date.now();
    let itemsCount = 0;
    let pagesCount = 0;
    const errors: string[] = [];

    await options.onLog('info', `🚀 开始采集，模式: ${config.mode}`, {
      mode: config.mode,
      startUrls: config.startUrls.length,
      maxItems: config.advanced.maxItems,
    });

    // 反反爬：重置状态
    this.cookieJar.clear();
    this.uaIndex = 0;
    this.lastReferer = '';
    this.loggedIn = false;

    // 反反爬：登录前置
    if (config.login?.enabled && config.login.loginUrl) {
      await options.onLog('info', '🔑 执行登录前置...');
      try {
        const loginOk = await this.executeLogin(config.login, config.antiCrawl, options);
        if (loginOk) {
          this.loggedIn = true;
          await options.onLog('info', '✅ 登录成功');
        } else {
          await options.onLog('warn', '⚠️ 登录未返回明确成功状态');
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await options.onLog('error', `❌ 登录失败: ${errMsg}`);
        errors.push(`登录失败: ${errMsg}`);
      }
    }

    try {
      switch (config.mode) {
        case 'http':
          await this.executeHttpMode(config, options, (i, p) => {
            itemsCount = i;
            pagesCount = p;
          }, errors);
          break;

        case 'html':
          await this.executeHtmlMode(config, options, (i, p) => {
            itemsCount = i;
            pagesCount = p;
          }, errors);
          break;

        case 'browser':
          await this.executeBrowserMode(config, options, (i, p) => {
            itemsCount = i;
            pagesCount = p;
          }, errors);
          break;

        case 'list-detail':
          await this.executeListDetailMode(config, options, (i, p) => {
            itemsCount = i;
            pagesCount = p;
          }, errors);
          break;

        default:
          throw new Error(`不支持的采集模式: ${config.mode}`);
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      errors.push(errMsg);
      await options.onLog('error', `❌ 采集异常终止: ${errMsg}`);
    }

    const durationMs = Date.now() - startTime;
    await options.onLog('info', `✅ 采集完成`, {
      itemsCount,
      pagesCount,
      durationMs,
      errorsCount: errors.length,
    });

    return {
      success: errors.length === 0,
      itemsCount,
      pagesCount,
      errors,
      durationMs,
    };
  }

  // ==================== 浏览器模式（Playwright） ====================

  /** 浏览器实例并发闸门：控制同时运行的无头浏览器数量（单实例约 300MB 内存） */
  private browserSlots = 0;
  private readonly MAX_BROWSER_INSTANCES = 2;
  private readonly BROWSER_SLOT_POLL_MS = 500;

  private async acquireBrowserSlot(): Promise<void> {
    while (this.browserSlots >= this.MAX_BROWSER_INSTANCES) {
      await new Promise((r) => setTimeout(r, this.BROWSER_SLOT_POLL_MS));
    }
    this.browserSlots++;
  }

  private releaseBrowserSlot(): void {
    if (this.browserSlots > 0) this.browserSlots--;
  }

  /**
   * 浏览器启动探测级联：PLAYWRIGHT_EXECUTABLE_PATH → 系统 Chrome → Edge
   *
   * 全部失败时给出可操作的错误提示（安装 Chrome 或 npx playwright-core install chromium）。
   */
  private async launchBrowser(): Promise<{ browser: any; channel: string }> {
    const { chromium } = await import('playwright-core');
    const commonArgs = ['--no-sandbox', '--disable-dev-shm-usage'];

    if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
      return {
        browser: await chromium.launch({
          headless: true,
          executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
          args: commonArgs,
        }),
        channel: 'PLAYWRIGHT_EXECUTABLE_PATH',
      };
    }
    try {
      return {
        browser: await chromium.launch({ headless: true, channel: 'chrome', args: commonArgs }),
        channel: 'chrome',
      };
    } catch {
      try {
        return {
          browser: await chromium.launch({ headless: true, channel: 'msedge', args: commonArgs }),
          channel: 'msedge',
        };
      } catch {
        throw new Error(
          '浏览器模式依赖系统 Chrome/Edge（或设置 PLAYWRIGHT_EXECUTABLE_PATH 环境变量），' +
          '请安装 Chrome 后重试，或在服务器执行 `npx playwright-core install chromium`。',
        );
      }
    }
  }

  /**
   * 浏览器自动化采集（Playwright 执行 browser.steps）
   *
   * 步骤：goto / click / type / wait / extract / screenshot / scroll；
   * 每步前检查 abortSignal，abort 时抛错终止；finally 保证关闭浏览器并释放闸门。
   * 单步失败记 error 继续（首个 goto 失败除外）；extract 结果经 onData 推入 dataset。
   */
  private async executeBrowserMode(
    config: ScraperConfig,
    options: {
      onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void>;
      onData: (item: Record<string, unknown>) => Promise<void>;
      abortSignal?: AbortSignal;
      onScreenshot?: (buffer: Buffer, meta?: Record<string, unknown>) => Promise<void>;
    },
    setProgress: (items: number, pages: number) => void,
    errors: string[],
  ): Promise<void> {
    const browserCfg = config.browser;
    if (!browserCfg?.steps?.length) {
      errors.push('浏览器模式缺少配置 (browser.steps)');
      await options.onLog('error', '❌ 浏览器模式缺少配置: browser.steps 不能为空');
      return;
    }

    await options.onLog('info', '🌐 启动浏览器实例（Playwright）…');
    await this.acquireBrowserSlot();

    let browser: any;
    let page: any;
    try {
      const launched = await this.launchBrowser();
      browser = launched.browser;
      await options.onLog('info', `✅ 浏览器已启动（${launched.channel}）`);
      page = await browser.newPage();
      const uaPool = config.antiCrawl?.uaPool ?? [];
      if (uaPool[0]) await page.setUserAgent(uaPool[0]);
      await page.setDefaultTimeout(30_000);
    } catch (err: unknown) {
      this.releaseBrowserSlot();
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`浏览器启动失败: ${msg}`);
      await options.onLog('error', `❌ 浏览器启动失败: ${msg}`);
      return;
    }

    let itemsCount = 0;
    let pagesCount = 0;

    try {
      for (let i = 0; i < browserCfg.steps.length; i++) {
        if (options.abortSignal?.aborted) throw new Error('采集已中止');
        if (itemsCount >= config.advanced.maxItems) break;

        const step = browserCfg.steps[i];
        const isGoto = step.action === 'goto' && !!step.value;
        try {
          const pushed = await this.applyBrowserStep(page, step, options);
          if (pushed) itemsCount++;
          if (isGoto) pagesCount++;
          setProgress(itemsCount, pagesCount);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`步骤 ${step.action} 执行失败: ${msg}`);
          await options.onLog('warn', `⚠️ 步骤 ${step.action} 失败: ${msg}`);
          // 首个 goto 失败直接终止；其余步骤失败继续（弹性采集）
          if (i === 0 && isGoto) throw err;
        }
      }
    } finally {
      await browser.close().catch(() => {});
      this.releaseBrowserSlot();
    }

    setProgress(itemsCount, pagesCount);
  }

  /**
   * 执行单个浏览器步骤；返回是否向 dataset 推送了数据
   *
   * extract 支持属性：text（默认）/ href / src / outerHTML / value / 任意属性名；
   * extractAll=true 时取全部匹配元素（数组字段）。
   */
  private async applyBrowserStep(
    page: any,
    step: BrowserStep,
    options: {
      onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void>;
      onData: (item: Record<string, unknown>) => Promise<void>;
      onScreenshot?: (buffer: Buffer, meta?: Record<string, unknown>) => Promise<void>;
      abortSignal?: AbortSignal;
    },
  ): Promise<boolean> {
    const { action, selector, value, timeout, extractAll } = step;
    const t = timeout ?? 30_000;

    switch (action) {
      case 'goto':
        if (!value) return false;
        await options.onLog('info', `🌐 打开页面: ${value}`);
        await page.goto(value, { waitUntil: 'domcontentloaded', timeout: t });
        return false;

      case 'click':
        if (!selector) return false;
        await options.onLog('info', `🖱 点击: ${selector}`);
        await page.click(selector, { timeout: timeout ?? 10_000 });
        return false;

      case 'type':
        if (!selector) return false;
        await options.onLog('info', `⌨️ 输入到: ${selector} = "${value ?? ''}"`);
        await page.type(selector, value ?? '', { delay: 30 });
        return false;

      case 'wait': {
        const waitValue = value ?? '';
        if (/^\d+$/.test(waitValue)) {
          await options.onLog('info', `⏳ 等待 ${waitValue}ms`);
          // 纯 JS 延迟必须可被 abort 中断，否则 abort 时要等整个 wait 结束才关浏览器
          await this.delayAbortable(Number(waitValue), options.abortSignal);
        } else if (waitValue) {
          await options.onLog('info', `⏳ 等待元素出现: ${waitValue}`);
          await page.waitForSelector(waitValue, { timeout: t });
        } else {
          await options.onLog('info', '⏳ 等待 1s');
          await this.delayAbortable(1000, options.abortSignal);
        }
        return false;
      }

      case 'extract': {
        if (!selector) return false;
        const attr = value || 'text';
        await options.onLog(
          'info',
          `📊 提取: ${selector} (${attr}${extractAll ? ', 全部' : ''})`,
        );
        // 注意：page.$eval/$$eval 的回调会被序列化到浏览器上下文执行，
        // 只允许引用自身参数（el/attrName），attrName 经 playwright 的 arg 显式传入
        const record: Record<string, unknown> = {
          url: page.url(),
          [selector]: extractAll
            ? await page.$$eval(selector, (els: any[], attrName: string) =>
                els.map((el: any) => {
                  if (attrName === 'text') return el.textContent?.trim() ?? '';
                  if (attrName === 'href') return el.getAttribute('href') ?? '';
                  if (attrName === 'src') return el.getAttribute('src') ?? '';
                  if (attrName === 'outerHTML') return el.outerHTML ?? '';
                  if (attrName === 'value') return el.value ?? '';
                  return el.getAttribute(attrName) ?? '';
                }), attr)
            : await page.$eval(selector, (el: any, attrName: string) => {
                if (attrName === 'text') return el.textContent?.trim() ?? '';
                if (attrName === 'href') return el.getAttribute('href') ?? '';
                if (attrName === 'src') return el.getAttribute('src') ?? '';
                if (attrName === 'outerHTML') return el.outerHTML ?? '';
                if (attrName === 'value') return el.value ?? '';
                return el.getAttribute(attrName) ?? '';
              }, attr),
          _crawledAt: new Date().toISOString(),
        };
        await options.onData(record);
        return true;
      }

      case 'screenshot':
        await options.onLog('info', '📸 截图');
        if (options.onScreenshot) {
          const buffer = await page.screenshot({ fullPage: selector === 'full' });
          await options.onScreenshot(buffer, { step: 'screenshot' });
        }
        return false;

      case 'scroll':
        if (value === 'bottom') {
          await options.onLog('info', '📜 滚动到底部');
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        } else {
          await options.onLog('info', '📜 向下滚动一屏');
          await page.evaluate(() => window.scrollBy(0, window.innerHeight));
        }
        return false;

      default:
        return false;
    }
  }

  // ==================== HTTP 模式 ====================

  /** 中止检查：采集循环每轮开始时调用，abort 时抛错终止采集 */
  private throwIfAborted(options: { abortSignal?: AbortSignal }): void {
    if (options.abortSignal?.aborted) {
      throw new Error('采集已中止');
    }
  }

  /** 可被 abortSignal 中断的延迟（browser 模式 wait 步骤用） */
  private delayAbortable(ms: number, signal?: AbortSignal): Promise<void> {
    if (!signal) return new Promise((r) => setTimeout(r, ms));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Error('采集已中止'));
        },
        { once: true },
      );
    });
  }

  private async executeHttpMode(
    config: ScraperConfig,
    options: {
      onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void>;
      onData: (item: Record<string, unknown>) => Promise<void>;
      abortSignal?: AbortSignal;
    },
    setProgress: (items: number, pages: number) => void,
    errors: string[],
  ): Promise<void> {
    const { http, extraction, pagination, advanced } = config;
    let itemsCount = 0;
    let pagesCount = 0;
    let currentUrl = http.url || config.startUrls[0]?.url;
    let offset = pagination.offsetStart ?? 0;
    let page = pagination.pageStart ?? 1;
    let hasMorePages = true;

    while (hasMorePages && itemsCount < advanced.maxItems) {
      this.throwIfAborted(options);
      if (!currentUrl) {
        await options.onLog('warn', '⚠️ 缺少 URL，停止采集');
        break;
      }

      pagesCount++;

      // 构建请求 URL（注入翻页参数）
      const url = this.buildPaginatedUrl(currentUrl, pagination, offset, page);

      await options.onLog('info', `📄 第 ${pagesCount} 页: ${url}`);

      // 发送 HTTP 请求
      const response = await this.sendRequest(url, http);

      if (!response) {
        errors.push(`第 ${pagesCount} 页请求失败: ${url}`);
        break;
      }

      // 尝试解析 JSON
      let data: unknown;
      try {
        if (typeof response.body === 'object' && response.body !== null) {
          data = response.body;
        } else if (typeof response.body === 'string') {
          data = JSON.parse(response.body);
        } else {
          data = response.body ?? {};
        }
      } catch {
        // 非 JSON 响应，如果模式是 http 但返回的不是 JSON，记录错误
        if (config.mode === 'http') {
          errors.push(`第 ${pagesCount} 页响应非 JSON: ${url}`);
          await options.onLog('warn', `⚠️ 响应非 JSON，跳过`);
          break;
        }
        data = response.body;
      }

      // 提取数据
      let extractedItems: Record<string, unknown>[];

      if (extraction.type === 'full' && extraction.fields.length === 0) {
        // 无字段配置，保存整个响应
        extractedItems = [typeof data === 'object' && data !== null
          ? data as Record<string, unknown>
          : { raw: String(data) }];
      } else if (extraction.type === 'jsonpath' || extraction.type === 'css') {
        // JSONPath 提取 - 先定位数组，再提取字段
        const items = this.locateArray(data, extraction);

        if (advanced.saveRaw) {
          // 同时保存原始数据
          extractedItems = items.length > 0
            ? items.map((item: unknown) => typeof item === 'object' && item !== null ? item as Record<string, unknown> : { raw: String(item) })
            : [{ raw: data }];
        } else {
          extractedItems = items.length > 0
            ? items.map((item: unknown) => extractFields(item, extraction.fields))
            : [];
        }

        // 如果提取结果为空但 fields 有配置，尝试直接从响应提取对象
        if (extractedItems.length === 0 && typeof data === 'object' && data !== null) {
          const directItem = extractFields(data, extraction.fields);
          if (Object.values(directItem).some(v => v !== null)) {
            extractedItems = [directItem];
          }
        }
      } else {
        extractedItems = [];
      }

      // 写入数据集
      for (const item of extractedItems) {
        if (itemsCount >= advanced.maxItems) break;
        const enrichedItem = {
          ...item,
          _sourceUrl: url,
          _page: pagesCount,
          _crawledAt: new Date().toISOString(),
        };
        await options.onData(enrichedItem);
        itemsCount++;
      }

      setProgress(itemsCount, pagesCount);
      await options.onLog('info', `   → 本页提取 ${extractedItems.length} 条，累计 ${itemsCount} 条`);

      // 翻页
      if (!pagination.enabled || itemsCount >= advanced.maxItems) {
        hasMorePages = false;
        break;
      }

      const nextUrl = this.getNextUrl(data, pagination, currentUrl);

      if (pagination.type === 'nextUrl') {
        if (nextUrl && nextUrl !== currentUrl) {
          currentUrl = nextUrl;
        } else {
          hasMorePages = false;
        }
      } else if (pagination.type === 'offset') {
        offset += pagination.offsetStep ?? 20;
        if (pagesCount >= pagination.maxPages) hasMorePages = false;
      } else if (pagination.type === 'page') {
        page++;
        if (pagesCount >= pagination.maxPages) hasMorePages = false;
      }

      // 请求间隔
      if (hasMorePages && advanced.requestDelayMs > 0) {
        await this.delay(advanced.requestDelayMs);
      }
    }
  }

  // ==================== HTML 模式 ====================

  private async executeHtmlMode(
    config: ScraperConfig,
    options: {
      onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void>;
      onData: (item: Record<string, unknown>) => Promise<void>;
      abortSignal?: AbortSignal;
    },
    setProgress: (items: number, pages: number) => void,
    errors: string[],
  ): Promise<void> {
    const { http, extraction, pagination, advanced } = config;
    let itemsCount = 0;
    let pagesCount = 0;
    let currentUrl = http.url || config.startUrls[0]?.url;
    let page = pagination.pageStart ?? 1;
    let hasMorePages = true;

    while (hasMorePages && itemsCount < advanced.maxItems) {
      this.throwIfAborted(options);
      if (!currentUrl) {
        await options.onLog('warn', '⚠️ 缺少 URL，停止采集');
        break;
      }

      pagesCount++;
      const url = this.buildPaginatedUrl(currentUrl, pagination, 0, page);

      await options.onLog('info', `📄 第 ${pagesCount} 页: ${url}`);

      // 发送 HTTP 请求
      const response = await this.sendRequest(url, http);
      if (!response) {
        errors.push(`第 ${pagesCount} 页请求失败: ${url}`);
        break;
      }

      const html = typeof response.body === 'string'
        ? response.body
        : String(response.body);

      // HTML 提取（自动检测 XPath / CSS 选择器）
      let extractedItems: Record<string, unknown>[];

      if (extraction.itemSelector && extraction.fields.length > 0) {
        // 列表模式：检测 itemSelector 是否为 XPath
        if (isXPathSelector(extraction.itemSelector)) {
          extractedItems = extractXpathList(html, extraction.itemSelector, extraction.fields);
          await options.onLog('debug', `   XPath 列表提取模式: ${extraction.itemSelector}`);
        } else {
          extractedItems = extractHtmlList(html, extraction.itemSelector, extraction.fields);
        }
      } else if (extraction.fields.length > 0) {
        // 字段模式：检测每个字段选择器类型
        const item: Record<string, unknown> = {};
        for (const field of extraction.fields) {
          if (isXPathSelector(field.selector)) {
            const values = extractXpath(html, field.selector, field.attribute);
            item[field.name] = values[0] || field.defaultValue || null;
          } else {
            const values = extractHtmlElements(html, field.selector, field.attribute);
            item[field.name] = values[0] || field.defaultValue || null;
          }
        }
        extractedItems = Object.values(item).some(v => v !== null) ? [item] : [];
      } else {
        // 无字段配置，保存原始 HTML 摘要
        const preview = html.substring(0, 1000);
        extractedItems = [{ raw: preview, _length: html.length }];
      }

      // 写入数据集
      for (const item of extractedItems) {
        if (itemsCount >= advanced.maxItems) break;
        const enrichedItem = {
          ...item,
          _sourceUrl: url,
          _page: pagesCount,
          _crawledAt: new Date().toISOString(),
        };
        await options.onData(enrichedItem);
        itemsCount++;
      }

      setProgress(itemsCount, pagesCount);
      await options.onLog('info', `   → 本页提取 ${extractedItems.length} 条，累计 ${itemsCount} 条`);

      // 翻页
      if (!pagination.enabled || itemsCount >= advanced.maxItems) {
        hasMorePages = false;
        break;
      }

      if (pagination.type === 'nextUrl') {
        // 从 HTML 中提取下一页链接
        const nextLinks = extractHtmlElements(html, pagination.nextUrlSelector || 'a.next, a[rel="next"]', 'href');
        const nextUrl = nextLinks[0];
        if (nextUrl && nextUrl !== currentUrl) {
          currentUrl = this.resolveUrl(nextUrl, currentUrl);
        } else {
          hasMorePages = false;
        }
      } else if (pagination.type === 'page') {
        page++;
        if (pagesCount >= pagination.maxPages) hasMorePages = false;
      } else {
        hasMorePages = false;
      }

      if (hasMorePages && advanced.requestDelayMs > 0) {
        await this.delay(advanced.requestDelayMs);
      }
    }
  }

  // ==================== 列表→详情页模式 ====================

  /**
   * 列表→详情页采集模式
   *
   * 流程：
   * 1. 采集列表页（支持翻页），提取每项数据 + 详情页 URL
   * 2. 遍历详情页 URL，逐个采集详情页字段
   * 3. 合并列表字段 + 详情字段，推送到数据集
   */
  private async executeListDetailMode(
    config: ScraperConfig,
    options: {
      onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void>;
      onData: (item: Record<string, unknown>) => Promise<void>;
      abortSignal?: AbortSignal;
    },
    setProgress: (items: number, pages: number) => void,
    errors: string[],
  ): Promise<void> {
    const ld = config.listDetail;
    if (!ld) {
      errors.push('缺少列表→详情页采集配置 (listDetail)');
      return;
    }

    const http = config.http;
    const advanced = config.advanced;
    let itemsCount = 0;
    let pagesCount = 0;
    const listItems: { fields: Record<string, unknown>; url: string }[] = [];

    await options.onLog('info', `📋 开始列表→详情页采集`, {
      listUrl: ld.listUrl,
      detailFields: ld.detailFields.length,
      maxItems: ld.maxDetailItems,
    });

    // ====== 阶段一：采集列表页 ======
    await options.onLog('info', '===== 阶段一：采集列表页 =====');

    let currentUrl = ld.listUrl || http.url || config.startUrls[0]?.url;
    let page = ld.pagination.pageStart ?? 1;
    let offset = ld.pagination.offsetStart ?? 0;
    let hasMorePages = true;

    while (hasMorePages && listItems.length < ld.maxDetailItems) {
      this.throwIfAborted(options);
      if (!currentUrl) {
        await options.onLog('warn', '⚠️ 列表页缺少 URL，停止采集');
        break;
      }

      pagesCount++;
      const paginatedUrl = this.buildPaginatedUrl(currentUrl, ld.pagination, offset, page);
      await options.onLog('info', `📄 列表页第 ${pagesCount} 页: ${paginatedUrl}`);

      const response = await this.sendRequest(paginatedUrl, http);
      if (!response) {
        errors.push(`列表页第 ${pagesCount} 页请求失败: ${paginatedUrl}`);
        break;
      }

      const html = typeof response.body === 'string' ? response.body : String(response.body);

      // 提取列表项
      let extractedItems: Record<string, unknown>[] = [];

      if (ld.itemSelector) {
        if (isXPathSelector(ld.itemSelector)) {
          extractedItems = extractXpathList(html, ld.itemSelector, ld.listFields.map(f => ({
            name: f.name,
            selector: f.selector,
            attribute: f.attribute,
            type: (f.type || 'auto') as any,
            defaultValue: f.defaultValue ?? null,
            required: false,
          })));
        } else {
          extractedItems = extractHtmlList(html, ld.itemSelector, ld.listFields.map(f => ({
            name: f.name,
            selector: f.selector,
            attribute: f.attribute,
            type: (f.type || 'auto') as any,
            defaultValue: f.defaultValue ?? null,
            required: false,
          })));
        }

        // 从列表项中提取详情页 URL
        for (const item of extractedItems) {
          if (listItems.length >= ld.maxDetailItems) break;

          const linkSel = ld.linkSelector || ld.linkField;
          let detailUrl = '';

          if (item[ld.linkField] && typeof item[ld.linkField] === 'string') {
            detailUrl = item[ld.linkField] as string;
            delete item[ld.linkField];
          } else if (ld.linkSelector) {
            const urls = extractHtmlElements(html, ld.linkSelector, 'href');
            const idx = listItems.length;
            detailUrl = urls[idx] || '';
          }

          // 补全相对 URL
          if (detailUrl && !detailUrl.startsWith('http')) {
            try {
              const base = new URL(currentUrl || ld.listUrl);
              detailUrl = new URL(detailUrl, base.origin).href;
            } catch {
              detailUrl = ld.detailUrlPrefix
                ? ld.detailUrlPrefix.replace(/\/$/, '') + '/' + detailUrl.replace(/^\//, '')
                : detailUrl;
            }
          }

          if (detailUrl) {
            listItems.push({ fields: item, url: detailUrl });
          } else {
            await options.onData({
              ...item,
              _sourceUrl: paginatedUrl,
              _page: pagesCount,
              _crawledAt: new Date().toISOString(),
            });
            itemsCount++;
          }
        }
      }

      setProgress(itemsCount, pagesCount);
      await options.onLog('info', `   列表页提取 ${extractedItems.length} 项，累计 ${listItems.length} 个待采详情`);

      // 列表页翻页
      if (!ld.pagination.enabled || listItems.length >= ld.maxDetailItems) {
        hasMorePages = false;
        break;
      }

      if (ld.pagination.type === 'nextUrl') {
        const links = extractHtmlElements(html, ld.pagination.nextUrlSelector || 'a.next, a[rel="next"]', 'href');
        const nextUrl = links[0];
        if (nextUrl && nextUrl !== currentUrl) {
          currentUrl = this.resolveUrl(nextUrl, currentUrl);
        } else { hasMorePages = false; }
      } else if (ld.pagination.type === 'page') {
        page++;
        if (pagesCount >= ld.pagination.maxPages) hasMorePages = false;
      } else if (ld.pagination.type === 'offset') {
        offset += ld.pagination.offsetStep ?? 20;
        if (pagesCount >= ld.pagination.maxPages) hasMorePages = false;
      } else { hasMorePages = false; }

      if (hasMorePages && advanced.requestDelayMs > 0) {
        await this.delay(advanced.requestDelayMs);
      }
    }

    // ====== 阶段二：采集详情页 ======
    await options.onLog('info', `===== 阶段二：采集详情页（共 ${listItems.length} 个） =====`);

    let detailIndex = 0;

    for (const item of listItems) {
      this.throwIfAborted(options);
      detailIndex++;
      await options.onLog('info', `🔗 详情页 ${detailIndex}/${listItems.length}: ${item.url}`);

      try {
        const response = await this.sendRequest(item.url, {
          ...http,
          url: item.url,
          retryCount: Math.min(http.retryCount, 2),
        });

        if (!response) {
          errors.push(`详情页请求失败: ${item.url}`);
          continue;
        }

        const detailHtml = typeof response.body === 'string'
          ? response.body
          : JSON.stringify(response.body);

        // 提取详情页字段
        const detailRecord: Record<string, unknown> = {};

        for (const field of ld.detailFields) {
          let values: string[];

          if (isXPathSelector(field.selector)) {
            values = extractXpath(detailHtml, field.selector, field.attribute);
          } else {
            values = extractHtmlElements(detailHtml, field.selector, field.attribute);
          }

          detailRecord[field.name] = values[0] || (field.defaultValue ?? null);
        }

        // 合并列表数据 + 详情数据
        const merged = {
          ...item.fields,
          ...detailRecord,
          _detailUrl: item.url,
          _crawledAt: new Date().toISOString(),
        };

        await options.onData(merged);
        itemsCount++;
        setProgress(itemsCount, pagesCount);
        await options.onLog('info', `   ✅ 详情 ${detailIndex} 完成，提取 ${ld.detailFields.length} 个字段`);

        if (detailIndex < listItems.length && ld.detailDelayMs > 0) {
          await this.delay(ld.detailDelayMs);
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        errors.push(`详情页采集失败: ${item.url} — ${errMsg}`);
        await options.onLog('error', `   ❌ ${errMsg}`);
      }
    }

    await options.onLog('info', `🏁 列表→详情采集完成: 列表 ${pagesCount} 页，详情 ${itemsCount} 项`);
  }

  // ==================== HTTP 请求 ====================

  /**
   * 发送 HTTP 请求，带反反爬增强
   * - 随机 UA 轮换
   * - Cookie 持久化（读/写）
   * - 自动 Referer
   * - 代理支持
   * - 重试机制
   */
  private async sendRequest(
    url: string,
    http: HttpRequestConfig,
    retryLeft?: number,
    antiCrawl?: AntiCrawlConfig,
  ): Promise<{ status: number; body: unknown } | null> {
    const maxRetries = retryLeft ?? http.retryCount;
    const timeoutMs = (http.timeoutSec || 30) * 1000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const { AntiCrawlConfig } = {} as any;
    const ac = antiCrawl || { uaPool: [], persistCookies: false, autoReferer: false } as any;

    try {
      // 构建请求头
      const headers: Record<string, string> = {
        'Accept': 'application/json, text/html, */*',
      };

      // 反反爬：随机 UA
      const uaPool = ac.uaPool?.length ? ac.uaPool : [];
      if (uaPool.length > 0) {
        headers['User-Agent'] = uaPool[this.uaIndex % uaPool.length];
        this.uaIndex++;
      } else {
        headers['User-Agent'] = 'Mozilla/5.0 (compatible; GoldenMiner/1.0; +https://xxx.app)';
      }

      // 反反爬：自动 Referer
      if (ac.autoReferer && this.lastReferer) {
        headers['Referer'] = this.lastReferer;
      } else if (http.headers?.some(h => h.key?.toLowerCase() === 'referer')) {
        // 已有手动设置 Referer
      }

      // 反反爬：Cookie 持久化
      try {
        const host = new URL(url).hostname;
        const storedCookie = this.cookieJar.get(host);
        if (storedCookie) {
          headers['Cookie'] = storedCookie;
        }
      } catch { /* URL 解析失败忽略 */ }

      // 应用配置的请求头
      for (const h of http.headers || []) {
        if (h.key && h.key.toLowerCase() !== 'user-agent' && h.key.toLowerCase() !== 'cookie') {
          headers[h.key] = h.value;
        }
      }

      // 应用认证
      this.applyAuth(headers, url, http.auth);

      // 构建请求选项
      const fetchOptions: RequestInit & { signal: AbortSignal } = {
        method: http.method || 'GET',
        headers,
        signal: controller.signal,
      };

      // 反反爬：代理
      if (ac.proxyUrl) {
        (fetchOptions as any).proxy = ac.proxyUrl;
      }

      // 请求体
      if (http.method && ['POST', 'PUT', 'PATCH'].includes(http.method.toUpperCase())) {
        if (http.contentType === 'json' && http.jsonBody) {
          headers['Content-Type'] = 'application/json';
          fetchOptions.body = http.jsonBody;
        } else if (http.contentType === 'form') {
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
          const params = new URLSearchParams();
          for (const f of http.formBody || []) {
            if (f.key) params.append(f.key, f.value);
          }
          fetchOptions.body = params.toString();
        } else if (http.contentType === 'text' && http.textBody) {
          headers['Content-Type'] = 'text/plain';
          fetchOptions.body = http.textBody;
        }
      }

      // 发送请求
      const response = await fetch(url, fetchOptions);
      clearTimeout(timeoutId);

      // 反反爬：Cookie 跟踪
      if (ac.persistCookies) {
        const setCookie = response.headers.get('set-cookie') || response.headers.get('Set-Cookie');
        if (setCookie) {
          try {
            const host = new URL(url).hostname;
            const existing = this.cookieJar.get(host) || '';
            const newCookies = setCookie.split(',').map((c: string) => c.split(';')[0].trim()).filter(Boolean);
            const merged = existing ? existing + '; ' + newCookies.join('; ') : newCookies.join('; ');
            this.cookieJar.set(host, merged);
          } catch { /* 忽略 */ }
        }
      }

      // 反反爬：更新 lastReferer
      if (ac.autoReferer) {
        this.lastReferer = url;
      }

      // 检查是否需要重试
      if (!response.ok && maxRetries > 0 &&
        (http.retryStatuses || [500, 502, 503]).includes(response.status)) {
        await this.delay(1000, ac);
        return this.sendRequest(url, http, maxRetries - 1, ac);
      }

      // 读取响应体
      const contentType = response.headers.get('content-type') || '';
      let body: unknown;

      if (contentType.includes('application/json')) {
        body = await response.json();
      } else {
        body = await response.text();
      }

      // 更新 URL（处理重定向）
      const resolvedUrl = response.url !== url ? response.url : undefined;

      return {
        status: response.status,
        body,
      };
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const errMsg = err instanceof Error ? err.message : String(err);

      if (maxRetries > 0) {
        await this.delay(1000, ac);
        return this.sendRequest(url, http, maxRetries - 1, ac);
      }

      this.logger.warn(`请求失败: ${url} — ${errMsg}`);
      return null;
    }
  }

  /** 应用认证配置到请求头或 URL */
  private applyAuth(
    headers: Record<string, string>,
    url: string,
    auth: HttpRequestConfig['auth'],
  ): void {
    if (!auth || auth.type === 'none') return;

    switch (auth.type) {
      case 'bearer':
        if (auth.bearerToken) {
          headers['Authorization'] = `Bearer ${auth.bearerToken}`;
        }
        break;
      case 'basic':
        if (auth.basicUsername) {
          const encoded = Buffer.from(
            `${auth.basicUsername}:${auth.basicPassword || ''}`,
          ).toString('base64');
          headers['Authorization'] = `Basic ${encoded}`;
        }
        break;
      case 'apiKey':
        if (auth.apiKeyName && auth.apiKeyValue) {
          if (auth.apiKeyLocation === 'query') {
            // query param 方式，会在 URL 中拼接
            this._pendingApiKeyParams = this._pendingApiKeyParams || [];
            this._pendingApiKeyParams.push({
              name: auth.apiKeyName,
              value: auth.apiKeyValue,
            });
          } else {
            headers[auth.apiKeyName] = auth.apiKeyValue;
          }
        }
        break;
    }
  }

  /** 待处理的 API Key query 参数 */
  private _pendingApiKeyParams: { name: string; value: string }[] = [];

  // ==================== 工具方法 ====================

  /** 构建带翻页参数的 URL */
  private buildPaginatedUrl(
    baseUrl: string,
    pagination: PaginationConfig,
    offset: number,
    page: number,
  ): string {
    if (!pagination.enabled) return baseUrl;

    let url = baseUrl;

    // 应用 API Key query 参数
    if (this._pendingApiKeyParams.length > 0) {
      const separator = url.includes('?') ? '&' : '?';
      url += separator + this._pendingApiKeyParams.map(
        (p) => `${encodeURIComponent(p.name)}=${encodeURIComponent(p.value)}`,
      ).join('&');
      this._pendingApiKeyParams = [];
    }

    if (pagination.type === 'offset') {
      const sep = url.includes('?') ? '&' : '?';
      url += `${sep}${encodeURIComponent(pagination.offsetParam || 'offset')}=${offset}`;
    } else if (pagination.type === 'page') {
      if (page > 1) {
        const sep = url.includes('?') ? '&' : '?';
        url += `${sep}${encodeURIComponent(pagination.pageParam || 'page')}=${page}`;
      }
    }

    return url;
  }

  /** 从响应数据中提取下一页 URL */
  private getNextUrl(
    data: unknown,
    pagination: PaginationConfig,
    currentUrl: string,
  ): string | null {
    if (!pagination.nextUrlSelector) return null;
    const nextUrl = resolveJsonPath(data, pagination.nextUrlSelector);
    return nextUrl ? String(nextUrl) : null;
  }

  /** 解析相对 URL 为绝对 URL */
  private resolveUrl(href: string, base: string): string {
    if (href.startsWith('http://') || href.startsWith('https://')) return href;
    try {
      const baseUrl = new URL(base);
      return new URL(href, baseUrl.origin).href;
    } catch {
      return href;
    }
  }

  /** 在数据中定位数组 */
  private locateArray(data: unknown, extraction: ExtractionConfig): unknown[] {
    if (Array.isArray(data)) return data;

    if (typeof data === 'object' && data !== null) {
      // 尝试从 fields 中的选择器推断数组位置
      if (extraction.fields.length > 0) {
        // 用第一个字段的选择器定位父级
        const firstField = extraction.fields[0];
        const parts = firstField.selector.split('.');
        if (parts.length > 1) {
          // 尝试逐步深入，找数组
          let current: unknown = data;
          for (let i = 0; i < parts.length - 1; i++) {
            const key = parts[i].replace(/^\$\.?/, '');
            if (!key) continue;
            current = (current as Record<string, unknown>)[key];
            if (Array.isArray(current)) return current;
          }
        }
      }

      // 遍历对象，找第一个数组
      for (const value of Object.values(data as Record<string, unknown>)) {
        if (Array.isArray(value)) return value;
      }
    }

    return [];
  }

  /** 延迟函数（支持随机范围） */
  private delay(ms: number, antiCrawl?: AntiCrawlConfig): Promise<void> {
    let delayMs = ms;
    if (antiCrawl && antiCrawl.delayMaxMs > antiCrawl.delayMinMs) {
      delayMs = antiCrawl.delayMinMs + Math.random() * (antiCrawl.delayMaxMs - antiCrawl.delayMinMs);
    }
    return new Promise((resolve) => setTimeout(resolve, Math.round(delayMs)));
  }

  /**
   * 执行登录前置流程
   */
  private async executeLogin(
    login: LoginConfig,
    antiCrawl: AntiCrawlConfig,
    options: { onLog: (level: string, message: string, detail?: Record<string, unknown>) => Promise<void> },
  ): Promise<boolean> {
    await options.onLog('info', `🔑 发送登录请求: ${login.loginUrl}`);

    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'application/json, text/html, */*',
    };
    if (login.loginContentType === 'json') headers['Content-Type'] = 'application/json';
    else if (login.loginContentType === 'form') headers['Content-Type'] = 'application/x-www-form-urlencoded';

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(login.loginUrl, {
        method: login.loginMethod,
        headers,
        body: login.loginBody || undefined,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (login.authExtractType === 'cookie') {
        const setCookie = response.headers.get('set-cookie') || response.headers.get('Set-Cookie');
        if (setCookie) {
          const host = new URL(login.loginUrl).hostname;
          const cookies = setCookie.split(',').map((c: string) => c.split(';')[0].trim()).filter(Boolean);
          this.cookieJar.set(host, cookies.join('; '));
          await options.onLog('info', `   ✅ 已提取 Cookie（${cookies.length} 个）`);
          return true;
        }
      } else if (login.authExtractType === 'header') {
        const authValue = response.headers.get(login.authHeaderName || 'Authorization');
        if (authValue) {
          const host = new URL(login.loginUrl).hostname;
          this.cookieJar.set(host, authValue);
          await options.onLog('info', `   ✅ 已提取认证头`);
          return true;
        }
      } else if (login.authExtractType === 'jsonpath') {
        const body = await response.json();
        const token = resolveJsonPath(body, login.authExtractPath || '$.token');
        if (token) {
          const prefix = login.tokenPrefix || '';
          const host = new URL(login.loginUrl).hostname;
          this.cookieJar.set(host, `${prefix}${token}`);
          await options.onLog('info', `   ✅ 已提取 Token`);
          return true;
        }
      }

      const anyCookie = response.headers.get('set-cookie');
      if (anyCookie) {
        const host = new URL(login.loginUrl).hostname;
        this.cookieJar.set(host, anyCookie.split(';')[0]);
      }
      return response.ok;
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      throw err;
    }
  }
}
