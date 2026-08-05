/**
 * robots.txt 解析与匹配（整站采集用）
 *
 * 实现标准 robots.txt 子集：
 * - User-agent: * 分组（其他 UA 组忽略）
 * - Allow / Disallow 规则（路径前缀匹配，$ 结尾精确匹配）
 * - 最长匹配优先（与标准一致：更长的规则生效，Allow 与 Disallow 同权）
 * - robots.txt 获取失败（404/网络错误）→ 视为全部允许（标准行为）
 */

interface RobotsRule {
  /** 规则列表（path 含 * 通配符，匹配时转正则；$ 结尾精确匹配） */
  rules: { path: string; allowed: boolean; exact: boolean }[];
}

/** 规则 path → 正则（转义特殊字符，* → .*，支持 RFC 9309 通配） */
function ruleToRegex(path: string, exact: boolean): RegExp {
  const escaped = path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(exact ? `^${escaped}$` : `^${escaped}`);
}

/** robots.txt 原始文本解析 */
export function parseRobotsTxt(text: string): RobotsRule {
  const rules: { path: string; allowed: boolean; exact: boolean }[] = [];
  let currentUa: string | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === 'user-agent') {
      currentUa = value.toLowerCase();
    } else if (field === 'allow' || field === 'disallow') {
      // 仅处理 * 组（覆盖所有 UA）；组未指定则视作 * 组
      if (currentUa === null || currentUa === '*') {
        if (!value) continue; // 空 Disallow = 全部允许（跳过，默认允许）
        const exact = value.endsWith('$');
        const path = exact ? value.slice(0, -1) : value;
        rules.push({ path, allowed: field === 'allow', exact });
      }
    }
  }
  return { rules };
}

/** 判断 URL 是否被 robots 规则允许（最长匹配优先，* 通配符支持） */
export function isAllowedByRobots(url: string, rule: RobotsRule | null): boolean {
  if (!rule) return true;
  let path: string;
  try {
    const u = new URL(url);
    // 匹配目标 = pathname + search（query string 参与匹配，如 /*?p= 规则）
    path = (u.pathname || '/') + u.search;
  } catch {
    return true;
  }

  // 最长匹配优先：扫描全部规则，取匹配且原始 path 最长的
  let matched: { path: string; allowed: boolean } | null = null;
  for (const r of rule.rules) {
    const hit = ruleToRegex(r.path, r.exact).test(path);
    if (hit && (!matched || r.path.length > matched.path.length)) {
      matched = r;
    }
  }
  return matched ? matched.allowed : true;
}

/** 从域名取 robots.txt URL */
export function robotsUrlFor(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}/robots.txt`;
  } catch {
    return null;
  }
}
