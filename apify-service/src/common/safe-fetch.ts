/**
 * 防 SSRF fetch
 *
 * 对目标 URL 做 DNS 解析并拒绝私网/环回/链路本地地址，
 * 防止 sitemapUrl / robots.txt 等用户可控 URL 打到内网端点。
 *
 * 防护点：
 * - hostname 黑名单（localhost / 裸 IP 私网段）
 * - DNS 解析后检查全部 A/AAAA 记录（防 DNS rebinding）
 * - 重定向时重新校验（fetch 的 redirect 跟随会绕过首跳检查）
 */

import { lookup } from 'node:dns/promises';

/** 判断 IPv4 是否属于私网/保留段 */
function isPrivateIpv4(a: number, b: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
  return false;
}

/**
 * 从 IPv6 地址中提取嵌入的 IPv4（mapped ::ffff:a.b.c.d / translated ::a.b.c.d，
 * 以及 hex 形式 ::ffff:aabb:ccdd），提取失败返回 null
 */
function extractEmbeddedIpv4(v6: string): string | null {
  // 形式 1: ::ffff:a.b.c.d 或 ::a.b.c.d（点分十进制尾段）
  const dotted = v6.match(/^::(?:ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (dotted) return `${dotted[1]}.${dotted[2]}.${dotted[3]}.${dotted[4]}`;

  // 形式 2: ::ffff:aabb:ccdd（hex 编码 IPv4，段长 1-4 位）
  const hexMapped = v6.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const pad = (h: string) => h.padStart(4, '0');
    const a = parseInt(pad(hexMapped[1]).slice(0, 2), 16);
    const b = parseInt(pad(hexMapped[1]).slice(2), 16);
    const c = parseInt(pad(hexMapped[2]).slice(0, 2), 16);
    const d = parseInt(pad(hexMapped[2]).slice(2), 16);
    return `${a}.${b}.${c}.${d}`;
  }
  return null;
}

/** 判断 IP 是否属于私网/保留段（IPv4 + IPv6，含 mapped/translated 形式） */
export function isPrivateIp(ip: string): boolean {
  // IPv4
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    return isPrivateIpv4(Number(v4[1]), Number(v4[2]));
  }
  // IPv6
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  // 全零完整形式
  if (/^(0:){7}0$/.test(lower)) return true;
  // link-local（fe80::/10 = fe80–febf：fe + 第3位 8/9/a/b + 第4位任意 hex + 冒号）
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return true;
  // ULA fc00::/7（fc00–fdff，前 3 段任意 hex）
  if (/^f[cd][0-9a-f][0-9a-f]:/.test(lower)) return true;
  // IPv4-mapped / translated（::ffff:x / ::x）
  if (lower.startsWith('::ffff:') || lower.startsWith('::')) {
    const embedded = extractEmbeddedIpv4(lower);
    if (embedded) {
      const m = embedded.match(/^(\d{1,3})\.(\d{1,3})/);
      if (m) return isPrivateIpv4(Number(m[1]), Number(m[2]));
    }
  }
  return false;
}

/** 检查 URL 目标是否允许访问（私网拒绝）。抛错表示禁止 */
export async function assertUrlAllowed(urlStr: string): Promise<void> {
  let hostname: string;
  try {
    hostname = new URL(urlStr).hostname;
  } catch {
    throw new Error('非法 URL');
  }

  const lower = hostname.toLowerCase();
  // 字面私网 hostname
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local')) {
    throw new Error('SSRF 拦截: 禁止访问内网主机');
  }

  // 字面 IP
  if (isPrivateIp(hostname)) {
    throw new Error('SSRF 拦截: 禁止访问私网地址');
  }

  // DNS 解析后检查（防 rebinding）
  try {
    const addrs = await lookup(hostname, { all: true });
    for (const a of addrs) {
      if (isPrivateIp(a.address)) {
        throw new Error(`SSRF 拦截: ${hostname} 解析到私网地址 ${a.address}`);
      }
    }
  } catch (err: any) {
    // 解析失败：交给 fetch 处理（可能临时 DNS 故障），但私网命中必须拦截
    if (err?.message?.includes('SSRF')) throw err;
  }
}

/** 重定向最大跳数 */
const MAX_REDIRECTS = 5;

/** 防 SSRF fetch：首跳 + 每一跳重定向都校验目标，杜绝 302 → 内网绕过 */
export async function safeFetch(
  urlStr: string,
  init?: RequestInit,
): Promise<Response> {
  let currentUrl = urlStr;
  let redirects = 0;
  while (true) {
    await assertUrlAllowed(currentUrl);
    const res = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });
    // 跟随重定向并逐跳校验
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      redirects++;
      if (redirects > MAX_REDIRECTS) {
        throw new Error('SSRF 拦截: 重定向次数过多');
      }
      try {
        currentUrl = new URL(location, currentUrl).href;
      } catch {
        throw new Error('SSRF 拦截: 非法重定向地址');
      }
      continue;
    }
    return res;
  }
}
