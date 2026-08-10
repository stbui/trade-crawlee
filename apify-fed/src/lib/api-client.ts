/**
 * 统一 API 客户端（Apify API v2）
 *
 * 封装 fetch + Apify 官方 API v2 响应格式解析。
 * 后端响应格式: 成功 { data: T }；失败 { error: { message, type, data } }（非 2xx）
 */

import { getAppMessage } from '../providers/message-bridge';

/** API 基础路径（Apify API v2） */
export const BASE = '/v2';

/** token 存储键（localStorage） */
export const TOKEN_STORAGE_KEY = 'apify_token';

/** 读取当前 token */
export function getToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

/** 保存 token */
export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);
}

/** 生成认证头（Bearer token，支持 ?token= query 的直链场景） */
export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

/** 带状态码的 API 错误（供调用方区分 404 等场景） */
export class ApiError extends Error {
  statusCode?: number;
  constructor(message: string, statusCode?: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

/** 统一解析 v2 响应：成功取 json.data；错误解 { error: { message } } throw */
export async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      message = json?.error?.message || message;
    } catch {
      // 非 JSON 错误体，保留 HTTP 状态
    }
    if (res.status === 401) {
      setToken(null);
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
    throw new ApiError(message, res.status);
  }
  const json = await res.json();
  // v2 资源端点统一 { data: T } 包装；个别端点（如导出流）由调用方直接处理
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T;
}

/** 合并认证头与调用方自定义头（后者优先，避免覆盖 Authorization） */
function mergeHeaders(options?: RequestInit): Record<string, string> {
  const custom = (options?.headers ?? {}) as Record<string, string>;
  return { ...authHeaders(), ...custom };
}

/** 构建带错误处理的 fetch（Bearer token 认证） */
export async function apiFetch<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  try {
    const res = await fetch(url, {
      ...options,
      headers: mergeHeaders(options),
    });
    return await handleResponse<T>(res);
  } catch (err) {
    // 404（资源不存在）不弹全局错误——页面自行展示空态（如 run-detail 的"运行记录不存在"）
    const isNotFound = err instanceof ApiError && err.statusCode === 404;
    if (!isNotFound) {
      const msg = err instanceof Error ? err.message : '请求失败';
      getAppMessage()?.error(msg);
    }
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
      ...options,
      headers: mergeHeaders(options),
    });
    return await handleResponse<T>(res);
  } catch {
    return null;
  }
}

/**
 * 分页列表请求：v2 裸数组端点（dataset items）返回数组、总数在 x-apify-pagination-total
 * 响应头；对象端点（{ items, total }）以 body total 为准。统一返回 { items, total }。
 */
export async function apiFetchList<T>(
  url: string,
  options?: RequestInit,
): Promise<{ items: T[]; total: number }> {
  try {
    const res = await fetch(url, { ...options, headers: mergeHeaders(options) });
    const data = await handleResponse<T[] | { items?: T[]; total?: number }>(res);
    const headerTotal = Number(res.headers.get('x-apify-pagination-total'));
    if (Array.isArray(data)) {
      return { items: data, total: Number.isFinite(headerTotal) ? headerTotal : data.length };
    }
    return {
      items: data?.items ?? [],
      total: data?.total ?? (Number.isFinite(headerTotal) ? headerTotal : 0),
    };
  } catch (err) {
    // 404（资源不存在）不弹全局错误——页面自行展示空态（与 apiFetch 一致）
    const isNotFound = err instanceof ApiError && err.statusCode === 404;
    if (!isNotFound) {
      const msg = err instanceof Error ? err.message : '请求失败';
      getAppMessage()?.error(msg);
    }
    throw err;
  }
}
