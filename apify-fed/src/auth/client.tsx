'use client';

import { api } from "@/utils/resource";
import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { apiFetch, apiFetchSilent, getToken, setToken, authHeaders } from '../lib/api-client';

export interface UserInfo {
  id: string
  username: string
  email: string
  role: string
}

interface AuthContextType {
  user: UserInfo | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  register: (username: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    try {
      const token = getToken();
      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }
      const data = await apiFetchSilent<{ id: string; username: string; email: string; role: string }>(api.me);
      if (data) {
        setUser({ id: data.id, username: data.username, email: data.email ?? '', role: data.role });
      } else {
        setToken(null);
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchMe(); }, [fetchMe]);

  const login = useCallback(async (username: string, password: string) => {
    const data = await apiFetch<{ token: string; user: UserInfo }>(api.login, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    setToken(data.token);
    setUser(data.user);
  }, []);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const data = await apiFetch<{ token: string; user: UserInfo }>(api.register, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password }),
    });
    setToken(data.token);
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}

/** 供 settings 等页面更新当前用户信息后同步本地状态 */
export { authHeaders, getToken, setToken };
