/**
 * Refine Auth Provider — 接驳 v2 认证体系（Bearer token）
 *
 * 端点：
 * - GET  /v2/users/me      → 检查当前登录态
 * - POST /v2/users/login   → 登录
 * - POST /v2/users/register → 注册
 */

import { api } from "@/utils/resource";
import type { AuthProvider } from '@refinedev/core';
import { apiFetch, apiFetchSilent, getToken, setToken, authHeaders } from '../lib/api-client';

/** /v2/users/me 响应缓存 — check/getIdentity/getPermissions 共享一次请求 */
let authMeCache: { data: any; expiresAt: number } | null = null;
const AUTH_CACHE_TTL = 5000; // 5 秒

async function getAuthMe(): Promise<any | null> {
  const token = getToken();
  if (!token) return null;
  if (authMeCache && Date.now() < authMeCache.expiresAt) return authMeCache.data;
  const data = await apiFetchSilent<any>(api.me);
  authMeCache = { data, expiresAt: Date.now() + AUTH_CACHE_TTL };
  return data;
}

export const authProvider: AuthProvider = {
  /** 登录 */
  login: async (params) => {
    try {
      const data = await apiFetch<{ token: string; user: unknown }>(api.login, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ username: params.username, password: params.password }),
      });
      setToken(data.token);
      return {
        success: true,
        redirectTo: '/apify',
        successNotification: { message: '登录成功', description: '' },
      };
    } catch (err) {
      return {
        success: false,
        error: { message: err instanceof Error ? err.message : '登录失败', statusCode: 401 },
      };
    }
  },

  /** 退出 */
  logout: async () => {
    setToken(null);
    return { success: true, redirectTo: '/login' };
  },

  /** 检查认证状态 GET /v2/users/me */
  check: async () => {
    try {
      const data = await getAuthMe();
      if (data) return { authenticated: true };
      return { authenticated: false, redirectTo: '/login', logout: true };
    } catch {
      return { authenticated: false, redirectTo: '/login', logout: true };
    }
  },

  /** 发生错误时 */
  onError: async (error) => {
    if (error.status === 401) {
      setToken(null);
      return { logout: true, redirectTo: '/login' };
    }
    return {};
  },

  /** 注册 */
  register: async (params) => {
    try {
      await apiFetch(api.register, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ username: params.username, email: params.email, password: params.password }),
      });
      return {
        success: true,
        redirectTo: '/login',
        successNotification: { message: '注册成功', description: '' },
      };
    } catch (err) {
      return {
        success: false,
        error: { message: err instanceof Error ? err.message : '注册失败', statusCode: 400 },
      };
    }
  },

  /** 获取用户身份 */
  getIdentity: async () => {
    try {
      const data = await getAuthMe();
      return data ?? null;
    } catch {
      return null;
    }
  },

  /** 获取用户权限 */
  getPermissions: async () => {
    try {
      const data = await getAuthMe();
      return data?.role || null;
    } catch {
      return null;
    }
  },
};
