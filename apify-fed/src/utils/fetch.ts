/**
 * 统一 fetch（Apify API v2 便捷层）
 *
 * 基于 lib/api-client 的方法语义封装：泛型返回、query 序列化、JSON body 自动编码。
 * token 注入、401 跳登录、{ data: T } 解包、错误 toast 由底层 apiFetch 统一处理，勿在此重复实现。
 *
 * 用法：
 *   const list = await get<{ items: Actor[] }>('/v2/acts', { query: { limit: 10 } });
 *   const created = await post<{ id: string }>('/v2/acts', { name: 'demo' });
 */

import { apiFetch, BASE } from '../lib/api-client';

export { BASE };
export type { ApiError } from '../lib/api-client';

/** 请求选项：在原 RequestInit 基础上扩展 query 与 JSON body 便利 */
export interface FetchOptions extends Omit<RequestInit, 'body'> {
  /** URL 查询参数（自动序列化为 query string，null/undefined 跳过） */
  query?: Record<string, string | number | boolean | null | undefined>;
  /** 请求体（对象自动 JSON.stringify 并补 Content-Type: application/json） */
  body?: unknown;
}

/** 对象转 URL query string */
export function buildQuery(params?: FetchOptions['query']): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/** 核心请求：拼 query → JSON 序列化 → 委托 apiFetch */
export async function request<T>(
  url: string,
  options: FetchOptions = {},
): Promise<T> {
  const { query, body, headers, ...rest } = options;

  let finalBody: BodyInit | undefined;
  let finalHeaders = headers as Record<string, string> | undefined;
  if (body !== undefined) {
    finalBody = JSON.stringify(body);
    finalHeaders = { 'Content-Type': 'application/json', ...finalHeaders };
  }

  return apiFetch<T>(`${url}${buildQuery(query)}`, {
    ...rest,
    ...(finalHeaders ? { headers: finalHeaders } : {}),
    ...(finalBody !== undefined ? { body: finalBody } : {}),
  });
}

/** GET 请求 */
export const get = <T>(url: string, options?: FetchOptions): Promise<T> =>
  request<T>(url, { ...options, method: 'GET' });

/** POST 请求（body 为请求体，可省） */
export const post = <T>(url: string, body?: unknown, options?: FetchOptions): Promise<T> =>
  request<T>(url, { ...options, method: 'POST', ...(body !== undefined ? { body } : {}) });

/** PUT 请求 */
export const put = <T>(url: string, body?: unknown, options?: FetchOptions): Promise<T> =>
  request<T>(url, { ...options, method: 'PUT', ...(body !== undefined ? { body } : {}) });

/** PATCH 请求 */
export const patch = <T>(url: string, body?: unknown, options?: FetchOptions): Promise<T> =>
  request<T>(url, { ...options, method: 'PATCH', ...(body !== undefined ? { body } : {}) });

/** DELETE 请求 */
export const del = <T>(url: string, options?: FetchOptions): Promise<T> =>
  request<T>(url, { ...options, method: 'DELETE' });
