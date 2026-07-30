/**
 * Refine Auth Provider — 接驳现有认证体系
 *
 * 使用与现有 useAuth 相同的 API 端点（session/cookie 模式），
 * 确保 Refine 认证状态与现有 AuthContext 保持同步。
 *
 * 端点：
 * - GET  /api/auth/me       → 检查当前登录态
 * - POST /api/auth/login    → 登录
 * - POST /api/auth/register → 注册
 * - POST /api/auth/logout   → 退出
 */

import type { AuthProvider } from '@refinedev/core';

/** 后端响应格式 */
interface ApiResponse<T = unknown> {
  error_code: number
  data?: T
  msg?: string
}

/** /api/auth/me 响应缓存 — check/getIdentity/getPermissions 共享一次请求 */
let authMeCache: { data: ApiResponse; expiresAt: number } | null = null;
const AUTH_CACHE_TTL = 5000; // 5 秒

async function getAuthMe(): Promise<ApiResponse> {
  if (authMeCache && Date.now() < authMeCache.expiresAt) return authMeCache.data;
  const res = await fetch('/api/auth/me', { credentials: 'include' });
  const json: ApiResponse = await res.json();
  authMeCache = { data: json, expiresAt: Date.now() + AUTH_CACHE_TTL };
  return json;
}

async function post(url: string, body: Record<string, unknown>): Promise<ApiResponse> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'include',
  });
  return res.json();
}

export const authProvider: AuthProvider = {
  /** 登录 */
  login: async (params) => {
    try {
      const json = await post('/api/auth/login', {
        username: params.username,
        password: params.password,
      });
      if (json.error_code === 0) {
        return {
          success: true,
          redirectTo: '/apify',
          successNotification: { message: '登录成功', description: '' },
        };
      }
      return {
        success: false,
        error: { message: json.msg || '登录失败', statusCode: 401 },
      };
    } catch {
      return { success: false, error: { message: '网络错误', statusCode: 500 } };
    }
  },

  /** 退出 */
  logout: async () => {
    try {
      await post('/api/auth/logout', {});
    } catch { /* 忽略退出报错 */ }
    return { success: true, redirectTo: '/login' };
  },

  /** 检查认证状态 GET /api/auth/me */
  check: async () => {
    try {
      const json = await getAuthMe();
      if (json.error_code === 0 && json.data) {
        return { authenticated: true };
      }
      return { authenticated: false, redirectTo: '/login', logout: true };
    } catch {
      return { authenticated: false, redirectTo: '/login', logout: true };
    }
  },

  /** 发生错误时 */
  onError: async (error) => {
    if (error.status === 401) {
      return { logout: true, redirectTo: '/login' };
    }
    return {};
  },

  /** 注册 */
  register: async (params) => {
    try {
      const json = await post('/api/auth/register', {
        username: params.username,
        email: params.email,
        password: params.password,
      });
      if (json.error_code === 0) {
        return {
          success: true,
          redirectTo: '/login',
          successNotification: { message: '注册成功', description: '' },
        };
      }
      return {
        success: false,
        error: { message: json.msg || '注册失败', statusCode: 400 },
      };
    } catch {
      return { success: false, error: { message: '网络错误', statusCode: 500 } };
    }
  },

  /** 获取用户身份 */
  getIdentity: async () => {
    try {
      const json = await getAuthMe();
      if (json.error_code === 0 && json.data) return json.data;
      return null;
    } catch {
      return null;
    }
  },

  /** 获取用户权限 */
  getPermissions: async () => {
    try {
      const json = await getAuthMe();
      if (json.error_code === 0 && json.data) {
        return (json.data as Record<string, unknown>).role || null;
      }
      return null;
    } catch {
      return null;
    }
  },
};
