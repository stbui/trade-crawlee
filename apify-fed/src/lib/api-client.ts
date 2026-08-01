/**
 * 统一 API 客户端
 *
 * 封装 fetch + 后端响应格式解析，供 data-provider 和各页面共用。
 * 后端响应格式: { error_code: 0, data: T, msg?: string }
 */

import { getAppMessage } from '../providers/message-bridge';

/** API 基础路径 */
export const BASE = '/api';

/** 统一解析后端响应，错误时 throw */
export async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  const json = await res.json();
  if (json.error_code !== 0) {
    throw new Error(json.msg || '请求失败');
  }
  return json.data as T;
}

/** 构建带错误处理的 fetch */
export async function apiFetch<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // 携带 cookie 中的 JWT Token
      ...options,
    });
    return await handleResponse<T>(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '请求失败';
    getAppMessage()?.error(msg);
    throw err;
  }
}

/** 静默请求（不弹错误提示），供轮询/可选操作使用 */
export async function apiFetchSilent<T>(
  url: string,
  options?: RequestInit,
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      ...options,
    });
    return await handleResponse<T>(res);
  } catch {
    return null;
  }
}
