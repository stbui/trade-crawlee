/**
 * URL → 菜单分类推导（整站采集分类标注）
 *
 * 建站系统站点（webBuilder/TRS 等）的栏目码内嵌在 URL 路径中，
 * 码呈父子前缀嵌套（6 位大类 → 9 位二级 → 12 位三级）。
 * 通过配置的码表（codeMap）将 URL 精确映射为分类路径，供链接层/快照层/数据层共用。
 */

export interface CategoryRule {
  /** 规则名（前端分类树展示用） */
  name?: string;
  /** 正则字符串，限定匹配的 URL 范围；空 = 全站 */
  urlPattern?: string;
  /** 栏目码 → 中文名（码父子前缀嵌套，如 "003001" → "003001001"） */
  codeMap: Record<string, string>;
}

export interface CategoryResult {
  /** 分类路径串，如 "工程建设/招标计划/房屋市政" */
  category: string;
  /** 栏目码链，如 ["003001", "003001006", "003001006001"] */
  categoryCodes: string[];
}

const CODE_LENGTHS = new Set([6, 9, 12]);

/**
 * 从 URL 推导分类；无匹配返回 null。
 * 算法：逐规则匹配 urlPattern（第一个命中生效）→ 取 path 中 6/9/12 位数字段 →
 * 贪心前缀链（首段在 codeMap 中，后续段必须是前一段的子码且在 codeMap 中）。
 */
export function categorizeUrl(
  url: string,
  rules: CategoryRule[] | null | undefined,
): CategoryResult | null {
  if (!Array.isArray(rules) || rules.length === 0 || !url) return null;

  for (const rule of rules) {
    if (!rule || typeof rule.codeMap !== 'object') continue;
    if (rule.urlPattern && !new RegExp(rule.urlPattern).test(url)) continue;

    let pathname: string;
    try {
      pathname = new URL(url).pathname;
    } catch {
      pathname = url;
    }

    const segments = pathname
      .split('/')
      .filter((s) => CODE_LENGTHS.has(s.length) && /^\d+$/.test(s));

    const chain: string[] = [];
    for (const seg of segments) {
      if (!(seg in rule.codeMap)) break;
      if (chain.length > 0 && !seg.startsWith(chain[chain.length - 1])) break;
      chain.push(seg);
    }
    if (!chain.length) continue;

    return {
      category: chain.map((c) => rule.codeMap[c]).join('/'),
      categoryCodes: chain,
    };
  }
  return null;
}

/** 读取配置中的 categoryRules（容错非数组/脏数据） */
export function parseCategoryRules(raw: unknown): CategoryRule[] | null {
  if (!Array.isArray(raw)) return null;
  const rules = raw.filter(
    (r): r is CategoryRule =>
      !!r && typeof r === 'object' && typeof (r as any).codeMap === 'object' &&
      (r as any).codeMap !== null,
  );
  return rules.length ? rules : null;
}
