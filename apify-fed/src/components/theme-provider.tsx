/**
 * ThemeProvider — 亮/暗主题状态（手动切换 + localStorage 持久化）
 *
 * 与 <html class="dark"> + globals.css 的 .dark 变量覆盖联动（Tailwind 侧），
 * antd 侧由 App.tsx 的 ConfigProvider 读取 useAppTheme().isDark 切换 algorithm。
 */
import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getTheme } from './theme';

export const THEME_MODE_KEY = 'apify_theme_mode';
export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  mode: ThemeMode
  isDark: boolean
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  isDark: false,
  toggleTheme: () => {},
});

/** 同步 class + localStorage（FOUC 内联脚本只负责初次设置，这里负责运行期写入） */
export function applyThemeMode(mode: ThemeMode) {
  try {
    localStorage.setItem(THEME_MODE_KEY, mode);
  } catch {
    /* 隐私模式等场景忽略 */
  }
  document.documentElement.classList.toggle('dark', mode === 'dark');
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() =>
    typeof localStorage !== 'undefined' && localStorage.getItem(THEME_MODE_KEY) === 'dark' ? 'dark' : 'light',
  );

  const toggleTheme = useCallback(() => {
    setMode(m => {
      const next: ThemeMode = m === 'dark' ? 'light' : 'dark';
      applyThemeMode(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyThemeMode(mode);
  }, [mode]);

  const value = useMemo<ThemeContextValue>(() => ({ mode, isDark: mode === 'dark', toggleTheme }), [mode, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

/** 读取 THEME 亮/暗色值（组件内 inline style 用） */
export function useAppThemeColors() {
  const { isDark } = useAppTheme();
  return useMemo(() => getTheme(isDark), [isDark]);
}
