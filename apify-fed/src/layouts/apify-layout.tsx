'use client';

/**
 * Apify Console 全局布局 — 白色侧栏 + 左指示条选中态
 *
 * 侧栏结构（全新设计）:
 *   [用户区: avatar + 用户名 + 下拉]
 *   ── 概览: 仪表盘 / 应用商店
 *   ── 执行器: 执行器 / 运行记录 / 保存的任务 / 定时任务
 *   ── 行业: 招投标 / 站点总览 / 模板建站
 *   ── 资源: 存储 / 代理 / 集成
 *   ── 开发: 开发中心(可展开 → 我的执行器/洞察/消息)
 *   ── 管理: 账单
 *   [管理区: 主题切换+设置]
 */

import { LogoutOutlined, SettingOutlined, MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { Suspense, useState, useEffect, useCallback } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { useAuth } from '@/auth/client';
import { StrokeIcon, ICONS, useAppTheme } from '@/components';
import { cn } from '@/components/lib/cn';
import PageLoader from '@/components/page-loader';
import { SideNavItem, SideSubItem, SideExpandItem, NavSection } from '@/components/SideNav';
import { RefineProvider } from '@/providers';

/* ================================================================
   导航配置
   ================================================================ */

interface NavItemDef {
  type: 'item'
  to: string
  label: string
  icon: React.ReactNode
  end?: boolean
}

type NavEntry = NavItemDef | { type: 'expand'; label: string; icon: React.ReactNode; children: NavItemDef[] }

const NAV_GROUPS: Array<{ title: string; items: NavEntry[] }> = [
  {
    title: '概览',
    items: [
      { type: 'item', to: '/apify', label: '仪表盘', icon: <StrokeIcon d={ICONS.dashboard} />, end: true },
      { type: 'item', to: '/apify/store', label: '应用商店', icon: <StrokeIcon d={ICONS.store} /> },
    ],
  },
  {
    title: '执行器',
    items: [
      { type: 'item', to: '/apify/actors', label: '执行器', icon: <StrokeIcon d={ICONS.actors} /> },
      { type: 'item', to: '/apify/crawlers', label: '爬虫', icon: <StrokeIcon d={ICONS.integrations} /> },
      { type: 'item', to: '/apify/actors/runs', label: '运行记录', icon: <StrokeIcon d={ICONS.runs} /> },
      { type: 'item', to: '/apify/actors/tasks', label: '保存的任务', icon: <StrokeIcon d={ICONS.tasks} /> },
      { type: 'item', to: '/apify/schedules', label: '定时任务', icon: <StrokeIcon d={ICONS.schedules} /> },
    ],
  },
  {
    title: '行业',
    items: [
      { type: 'item', to: '/apify/industry/tender', label: '招投标', icon: <StrokeIcon d={ICONS.filter} />, end: true },
      { type: 'item', to: '/apify/gov/sites', label: '站点总览', icon: <StrokeIcon d={ICONS.dashboard} />, end: true },
      { type: 'item', to: '/apify/gov', label: '模板建站', icon: <StrokeIcon d={ICONS.lightbulb} />, end: true },
    ],
  },
  {
    title: '资源',
    items: [
      { type: 'item', to: '/apify/storage', label: '存储', icon: <StrokeIcon d={ICONS.storage} /> },
      { type: 'item', to: '/apify/proxy', label: '代理', icon: <StrokeIcon d={ICONS.proxy} /> },
      { type: 'item', to: '/apify/actors/integrations', label: '集成', icon: <StrokeIcon d={ICONS.integrations} /> },
    ],
  },
  {
    title: '开发',
    items: [
      {
        type: 'expand',
        label: '开发中心',
        icon: <StrokeIcon d={ICONS.code} />,
        children: [
          { type: 'item', to: '/apify/my/actors', label: '我的执行器', icon: <StrokeIcon d={ICONS.lightbulb} /> },
          { type: 'item', to: '/apify/my/insights', label: '洞察', icon: <StrokeIcon d={ICONS.filter} /> },
          { type: 'item', to: '/apify/my/messaging', label: '消息', icon: <StrokeIcon d={ICONS.chat} /> },
        ],
      },
    ],
  },
  {
    title: '管理',
    items: [
      { type: 'item', to: '/apify/billing', label: '账单', icon: <StrokeIcon d={ICONS.billing} /> },
    ],
  },
];

export default function ApifyLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, loading, logout } = useAuth();
  const { isDark, toggleTheme } = useAppTheme();
  const [devOpen, setDevOpen] = useState(true);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Auth guard — 必须放在 useEffect 内，禁止渲染阶段调用 navigate
  useEffect(() => {
    if (!loading && !user) {
      navigate(`/login?redirect=${encodeURIComponent(pathname)}`, { replace: true });
    }
  }, [loading, user, navigate, pathname]);

  // 点击侧栏外关闭用户下拉
  useEffect(() => {
    if (!userMenuOpen) return;
    const close = () => setUserMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [userMenuOpen]);

  const handleLogout = useCallback(() => {
    logout();
    navigate('/login');
  }, [logout, navigate]);

  // Actors 主入口需要精确匹配（不能被 /apify/actors/runs 等误激活）
  // 注意: 必须放在提前 return 之前，保证 hooks 调用顺序稳定
  const isActorsRoot = useCallback(() => {
    if (!pathname.startsWith('/apify/actors')) return false;
    const rest = pathname.replace('/apify/actors', '');
    if (rest === '' || rest === '/') return true;
    if (rest.startsWith('/runs') || rest.startsWith('/tasks') || rest.startsWith('/integrations') ||
      rest.startsWith('/new')) return false;
    return true;
  }, [pathname]);

  if (!loading && !user) return null;

  const initial = user?.username?.charAt(0).toUpperCase() || '?';

  return (
    <RefineProvider>
      <div className="layout-shell leading-6">
        <aside className="flex w-60 flex-col overflow-hidden border-r border-line bg-surface">
          {/* ── 顶部用户区 ── */}
          <div className="shrink-0 border-b border-line p-3">
            <div className="relative">
              <button
                type="button"
                onClick={e => { e.stopPropagation(); setUserMenuOpen(v => !v); }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2 py-2 text-left transition-colors duration-100 hover:bg-bg-muted!"
              >
                <span className="grid size-8 select-none place-items-center rounded-full bg-gradient-to-br from-neutral-700 to-neutral-900 text-sm text-white ring-1 ring-line">
                  {initial}
                </span>
                <span className="flex-1">
                  <span className="block truncate text-sm font-semibold text-body">{user?.username || '未登录'}</span>
                  <span className="block text-xs text-muted">{user?.role === 'admin' ? '管理员' : '个人'}</span>
                </span>
                <StrokeIcon
                  d={ICONS.chevronDown}
                  size={12}
                  className={cn('shrink-0 text-muted transition-transform duration-150', userMenuOpen && 'rotate-180')}
                />
              </button>
              {userMenuOpen && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)]">
                  <div className="truncate border-b border-line px-3 py-2 text-xs text-muted">
                    {user?.email}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setUserMenuOpen(false); navigate('/apify/settings'); }}
                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm text-body-secondary transition-colors duration-100 hover:bg-bg-muted!"
                  >
                    <SettingOutlined /> 账户设置
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm text-failed transition-colors duration-100 hover:bg-bg-muted!"
                  >
                    <LogoutOutlined /> 退出登录
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* ── 主导航 ── */}
          <nav className="flex-1 overflow-y-auto px-4 pb-2">
            {NAV_GROUPS.map(group => (
              <NavSection key={group.title} title={group.title}>
                {group.items.map(item =>
                  item.type === 'expand' ? (
                    <SideExpandItem
                      key={item.label}
                      icon={item.icon}
                      label={item.label}
                      open={devOpen}
                      onToggle={() => setDevOpen(v => !v)}
                    >
                      {item.children.map(child => (
                        <SideSubItem key={child.to} to={child.to} icon={child.icon} label={child.label} />
                      ))}
                    </SideExpandItem>
                  ) : (
                    <SideNavItem
                      key={item.to}
                      to={item.to}
                      icon={item.icon}
                      label={item.label}
                      end={item.end}
                      active={item.to === '/apify/actors' ? isActorsRoot() : undefined}
                    />
                  ),
                )}
              </NavSection>
            ))}
          </nav>

          {/* ── 底部管理区 ── */}
          <div className="shrink-0 border-t border-line px-2 py-2">
            <div className="flex items-center gap-1">
              <Button
                type="text"
                size="middle"
                aria-label="设置"
                title="设置"
                onClick={() => navigate('/apify/settings')}
                className="flex-1 justify-start text-muted hover:bg-bg-muted!"
              >
                设置
              </Button>
              <Button
                type="text"
                size="middle"
                aria-label="切换暗色模式"
                title="切换暗色模式"
                className="shrink-0 text-muted"
                icon={isDark ? <SunOutlined /> : <MoonOutlined />}
                onClick={toggleTheme}
              />
            </div>
          </div>
        </aside>

        <main className="main">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </RefineProvider>
  );
}
