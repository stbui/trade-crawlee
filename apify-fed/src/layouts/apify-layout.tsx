'use client';

/**
 * Apify Console 全局布局 — 白色侧栏 + 左指示条选中态
 *
 * 侧栏结构（全新设计）:
 *   [品牌区 ⚡ Apify + 折叠按钮]
 *   [搜索 ⌘K + 通知铃铛(红点)]
 *   ── 概览: 仪表盘 / 应用商店
 *   ── 执行器: 执行器 / 运行记录 / 保存的任务 / 定时任务
 *   ── 资源: 存储 / 代理 / 集成
 *   ── 开发: 开发中心(可展开 → 我的执行器/洞察/消息)
 *   ── 管理: 设置 / 账单
 *   [用户区: avatar + 用户名 + 下拉]
 */

import { QuestionCircleOutlined, LogoutOutlined, SettingOutlined } from '@ant-design/icons';
import { Suspense, useState, useEffect, useCallback } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { useAuth } from '@/auth/client';
import { StrokeIcon, ICONS } from '@/components';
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
      { type: 'item', to: '/apify/actors/runs', label: '运行记录', icon: <StrokeIcon d={ICONS.runs} /> },
      { type: 'item', to: '/apify/actors/tasks', label: '保存的任务', icon: <StrokeIcon d={ICONS.tasks} /> },
      { type: 'item', to: '/apify/schedules', label: '定时任务', icon: <StrokeIcon d={ICONS.schedules} /> },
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
      { type: 'item', to: '/apify/settings', label: '设置', icon: <StrokeIcon d={ICONS.settings} /> },
      { type: 'item', to: '/apify/billing', label: '账单', icon: <StrokeIcon d={ICONS.billing} /> },
    ],
  },
];

export default function ApifyLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, loading, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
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

  if (!loading && !user) return null;

  // Actors 主入口需要精确匹配（不能被 /apify/actors/runs 等误激活）
  const isActorsRoot = useCallback(() => {
    if (!pathname.startsWith('/apify/actors')) return false;
    const rest = pathname.replace('/apify/actors', '');
    if (rest === '' || rest === '/') return true;
    if (rest.startsWith('/runs') || rest.startsWith('/tasks') || rest.startsWith('/integrations') ||
        rest.startsWith('/new')) return false;
    return true;
  }, [pathname]);

  const initial = user?.username?.charAt(0).toUpperCase() || '?';
  const isCollapsed = collapsed;

  return (
    <RefineProvider>
      <div className="flex h-screen w-full min-w-0 bg-white font-sans text-sm leading-5 text-neutral-900">
        <aside
          className={cn(
            'flex flex-col overflow-hidden border-r border-neutral-200 bg-white transition-[width] duration-200',
            isCollapsed ? 'w-16' : 'w-60',
          )}
        >
          {/* ── 品牌区 ── */}
          <div className={cn('flex h-14 shrink-0 items-center gap-2.5 px-3', isCollapsed && 'justify-center px-0')}>
            <NavLink to="/apify" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary! text-lg text-white! no-underline!" title="Apify">
              ⚡
            </NavLink>
            {!isCollapsed && (
              <>
                <span className="text-sm font-semibold tracking-tight">Apify</span>
                <button
                  type="button"
                  title="折叠侧栏"
                  onClick={() => setCollapsed(v => !v)}
                  className="ml-auto flex size-8 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-base text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700"
                >
                  <StrokeIcon d={ICONS.collapse} />
                </button>
              </>
            )}
          </div>

          {/* ── 搜索 + 通知 ── */}
          <div className={cn('flex shrink-0 items-center gap-1 px-3 pb-1', isCollapsed && 'flex-col gap-1.5 px-0 pb-2')}>
            {isCollapsed ? (
              <button
                type="button"
                title="搜索"
                className="flex size-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <StrokeIcon d={ICONS.search} />
              </button>
            ) : (
              <button
                type="button"
                className="flex h-8 flex-1 cursor-pointer items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 text-sm text-neutral-500 transition-colors hover:border-neutral-300"
              >
                <span className="flex items-center gap-2">
                  <StrokeIcon d={ICONS.search} size={14} />
                  <span>搜索...</span>
                </span>
                <span className="flex items-center gap-0.5 rounded-sm border border-neutral-200 bg-white px-1.5 py-px text-[10px] text-neutral-500">
                  <StrokeIcon d={ICONS.cmd} size={11} />K
                </span>
              </button>
            )}
            <button
              type="button"
              aria-label="通知"
              title="通知"
              className={cn(
                'relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900',
                isCollapsed && 'mt-1',
              )}
            >
              <StrokeIcon d={ICONS.bell} />
              <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-failed" />
            </button>
          </div>

          {/* ── 主导航 ── */}
          <nav className="flex-1 overflow-y-auto px-2 pb-2">
            {NAV_GROUPS.map(group => (
              <NavSection key={group.title} title={group.title} collapsed={isCollapsed}>
                {group.items.map(item =>
                  item.type === 'expand' ? (
                    <SideExpandItem
                      key={item.label}
                      icon={item.icon}
                      label={item.label}
                      open={devOpen}
                      onToggle={() => setDevOpen(v => !v)}
                      collapsed={isCollapsed}
                    >
                      {item.children.map(child => (
                        <SideSubItem key={child.to} to={child.to} icon={child.icon} label={child.label} collapsed={isCollapsed} />
                      ))}
                    </SideExpandItem>
                  ) : (
                    <SideNavItem
                      key={item.to}
                      to={item.to}
                      icon={item.icon}
                      label={item.label}
                      end={item.end}
                      collapsed={isCollapsed}
                      active={item.to === '/apify/actors' ? isActorsRoot() : undefined}
                    />
                  ),
                )}
              </NavSection>
            ))}
          </nav>

          {/* ── 底部用户区 ── */}
          {isCollapsed && (
            <div className="flex justify-center py-1">
              <button
                type="button"
                title="展开侧栏"
                onClick={() => setCollapsed(false)}
                className="flex size-8 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <StrokeIcon d={ICONS.panel} />
              </button>
            </div>
          )}
          <div className="shrink-0 border-t border-neutral-200 p-3">
            {isCollapsed ? (
              <button
                type="button"
                title={user?.username || '用户'}
                onClick={() => setCollapsed(false)}
                className="flex size-8 w-full cursor-pointer items-center justify-center rounded-full border-0 bg-neutral-800 text-sm font-medium text-white"
              >
                {initial}
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); setUserMenuOpen(v => !v); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left hover:bg-neutral-100"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-sm font-medium text-white">
                    {initial}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-neutral-900">{user?.username || '未登录'}</span>
                    <span className="block text-xs text-neutral-500">{user?.role === 'admin' ? 'Admin' : 'Personal'}</span>
                  </span>
                  <StrokeIcon d={ICONS.chevronDown} size={12} />
                </button>
                {userMenuOpen && (
                  <div className="absolute bottom-full left-0 right-0 z-50 mb-1 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)]">
                    <div className="border-b border-neutral-100 px-3 py-2 text-xs text-neutral-500">
                      {user?.email}
                    </div>
                    <button
                      type="button"
                      onClick={() => { setUserMenuOpen(false); navigate('/apify/settings'); }}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100"
                    >
                      <SettingOutlined /> 账户设置
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm text-failed hover:bg-neutral-100"
                    >
                      <LogoutOutlined /> 退出登录
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto bg-white">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </RefineProvider>
  );
}
