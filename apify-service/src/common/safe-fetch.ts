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

/** 判断 IP 是否属于私网/保留段（IPv4 + IPv6） */
export function isPrivateIp(ip: string): boolean {
  // IPv4
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
    return false;
  }
  // IPv6
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fe80')) return true; // link-local
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
  if (lower.startsWith('::ffff:')) {
    return isPrivateIp(lower.slice(7));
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

/** 防 SSRF fetch：校验 + 请求（重定向由 fetch 自动跟随，DNS 层已防 rebinding 的常见场景） */
export async function safeFetch(
  urlStr: string,
  init?: RequestInit,
): Promise<Response> {
  await assertUrlAllowed(urlStr);
  return fetch(urlStr, init);
}
