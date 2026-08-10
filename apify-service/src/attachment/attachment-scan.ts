/**
 * 附件链接识别（纯函数，无副作用）
 *
 * 从页面 HTML 提取所有 href/src，解析为绝对 URL，按附件规则正则过滤。
 * 规则示例（模板预置）：`\.(pdf|doc|docx|...)([?#]|$)`、`/(upload|attach|file|down|download)/`
 */

export interface ScannedAttachment {
  url: string;
  name: string;
}

/** 每页附件识别上限（防列表页海量规则命中拖垮解析） */
export const MAX_ATTACHMENTS_PER_PAGE = 20;

/** URL 路径末段 → 文件名（解码 + 兜底） */
export function filenameFromUrl(url: string): string {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
    const name = decodeURIComponent(seg);
    if (name) return name;
  } catch {
    /* 忽略非法 URL */
  }
  return 'attachment';
}

/** 扫描 HTML 中匹配附件规则的链接（按页去重，返回稳定顺序） */
export function scanHtmlForAttachments(
  html: string,
  pageUrl: string,
  rules: string[],
): ScannedAttachment[] {
  if (!rules.length || !html) return [];
  const patterns: RegExp[] = [];
  for (const r of rules) {
    if (typeof r !== 'string' || !r) continue;
    try {
      patterns.push(new RegExp(r, 'i'));
    } catch {
      /* 非法正则忽略 */
    }
  }
  if (!patterns.length) return [];

  const out: ScannedAttachment[] = [];
  const seen = new Set<string>();
  const hrefRe = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(html)) !== null) {
    const raw = m[1].trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('javascript:') || raw.startsWith('mailto:')) continue;
    let url: string;
    try {
      url = new URL(raw, pageUrl).href;
    } catch {
      continue;
    }
    if (!/^https?:/i.test(url)) continue;
    if (!patterns.some((p) => p.test(url))) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ url, name: filenameFromUrl(url) });
    if (out.length >= MAX_ATTACHMENTS_PER_PAGE) break;
  }
  return out;
}
