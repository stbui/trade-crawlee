/**
 * 页面结构提取器
 *
 * 职责：服务端抓取目标网页并提取结构信息（零依赖，正则实现），
 * 供 AI 生成与页面真实结构匹配的采集代码。
 */
import { BadRequestException } from '@nestjs/common';

export interface PageStructure {
  /** 原始目标 URL */
  url: string;
  /** 重定向后的最终 URL */
  finalUrl: string;
  /** 页面标题 */
  title: string;
  /** meta description（截断 300 字） */
  metaDescription: string;
  /** h1-h3 标题，最多 10 条 */
  headings: { tag: 'h1' | 'h2' | 'h3'; text: string }[];
  /** 页面内链接的绝对 URL，去重，最多 10 条 */
  sampleLinks: string[];
  /** 链接域名，去重，最多 10 个 */
  linkDomains: string[];
  /** 是否存在表格 */
  hasTable: boolean;
  /** <li> 数量，0 表示无列表 */
  listItemCount: number;
  /** <img> 数量 */
  imageCount: number;
  /** 最长的 3 个文本块（截断 200 字） */
  textSamples: string[];
  /** 剥离标签后的纯文本长度 */
  totalTextLength: number;
  /** 是否存在分页特征 */
  hasPagination: boolean;
  /** 抓取的 HTML 长度 */
  htmlLength: number;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const FETCH_TIMEOUT = 15_000;
const MAX_HTML_LENGTH = 500_000;

/** 剥离噪音节点（script/style/注释/noscript） */
function stripNoise(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
}

/** 去掉标签并折叠空白 */
function toText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** 校验并返回目标 URL，拦截非 http(s) 与内网地址 */
function resolveTargetUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new BadRequestException('目标地址不是合法的 URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new BadRequestException('目标地址必须是 http/https 协议');
  }
  const host = u.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '::1' || host.endsWith('.localhost');
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (isLocal || (isIp && isPrivateIp(host))) {
    throw new BadRequestException('不支持访问本地或内网地址');
  }
  return u;
}

/** IPv4 私网段判断（10.x / 172.16-31.x / 192.168.x / 127.x / 169.254.x） */
function isPrivateIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  const [a, b] = parts;
  if (a === 127 || a === 10 || a === 169) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

/**
 * 抓取目标页面并提取结构信息
 */
export async function fetchPageStructure(targetUrl: string): Promise<PageStructure> {
  const u = resolveTargetUrl(targetUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

  let res: Response;
  try {
    res = await fetch(u.href, {
      signal: controller.signal,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new BadRequestException('抓取目标页面超时（15 秒），请稍后重试');
    }
    throw new BadRequestException('无法访问目标 URL，请检查地址是否正确');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new BadRequestException(`目标页面返回状态码 ${res.status}，无法抓取`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    throw new BadRequestException('目标页面不是 HTML 页面（可能是 JSON/PDF 或接口地址），无法生成代码');
  }

  const rawHtml = await res.text().catch(() => '');
  const html = rawHtml.slice(0, MAX_HTML_LENGTH);
  const finalUrl = res.url || u.href;

  // 反爬验证页启发式判断
  if (/(challenge-platform|cf-chl|verify=captcha|captcha)/i.test(html) && !html.includes('</html>')) {
    throw new BadRequestException('目标页面可能受反爬保护（如 Cloudflare 验证），无法获取有效内容');
  }

  // 内容过短判定（空页面/验证码页/SPA 骨架）
  const stripped = toText(stripNoise(html));
  if (stripped.length < 50) {
    throw new BadRequestException('页面内容过短，可能是空页面或验证码页，无法生成代码');
  }

  return extractPageStructure(html, u.href, finalUrl);
}

/**
 * 从 HTML 中提取页面结构（纯函数，正则实现）
 */
export function extractPageStructure(html: string, url: string, finalUrl: string): PageStructure {
  const cleaned = stripNoise(html);

  // 标题
  const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? toText(titleMatch[1]) : '';

  // meta description（兼容 name 与 content 两种属性顺序）
  let metaDescription = '';
  const metaMatch =
    cleaned.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
    cleaned.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i);
  if (metaMatch) metaDescription = metaMatch[1].slice(0, 300);

  // 标题（h1-h3）
  const headings: PageStructure['headings'] = [];
  const headingRe = /<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(cleaned)) && headings.length < 10) {
    const text = toText(hm[2]);
    if (text.length > 1) headings.push({ tag: hm[1].toLowerCase() as any, text });
  }

  // 链接（绝对 URL + 域名）
  const links: string[] = [];
  const domains: string[] = [];
  const linkRe = /<a\b[^>]*href=["']([^"']+)["']/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(cleaned)) && links.length < 10) {
    const href = lm[1].trim();
    if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) continue;
    try {
      const abs = new URL(href, finalUrl).href;
      if (links.includes(abs)) continue;
      links.push(abs);
      const domain = new URL(abs).hostname;
      if (!domains.includes(domain) && domains.length < 10) domains.push(domain);
    } catch {
      /* 忽略无法解析的链接 */
    }
  }

  // 表格 / 列表 / 图片
  const hasTable = /<table\b/i.test(cleaned);
  const listItemCount = (cleaned.match(/<li\b/gi) || []).length;
  const imageCount = (cleaned.match(/<img\b/gi) || []).length;

  // 分页特征：rel="next" 或 常见分页文案/页码参数
  const hasPagination =
    /<link[^>]+rel=["']next["']/i.test(cleaned) ||
    /(下一页|下页|»|page=\d+|\bnext\b)/i.test(toText(cleaned));

  // 最长的 3 个文本块
  const textSamples: string[] = [];
  const pRe = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(cleaned)) !== null) {
    const text = toText(pm[1]);
    if (text.length > 20) textSamples.push(text);
  }
  if (textSamples.length === 0) {
    // 无 <p> 时退化为剥离标签后的整段文本
    const all = toText(cleaned);
    textSamples.push(all);
  }
  textSamples.sort((a, b) => b.length - a.length);

  const stripped = toText(cleaned);

  return {
    url,
    finalUrl,
    title: title.slice(0, 200),
    metaDescription,
    headings: headings.slice(0, 10),
    sampleLinks: links.slice(0, 10),
    linkDomains: domains.slice(0, 10),
    hasTable,
    listItemCount,
    imageCount,
    textSamples: textSamples.slice(0, 3).map(t => t.slice(0, 200)),
    totalTextLength: stripped.length,
    hasPagination,
    htmlLength: html.length,
  };
}
