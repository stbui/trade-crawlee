'use client';

/**
 * Apify Console 全局布局
 *
 * 严格对齐 apify.com/actors 抓包 DOM，URL 挂载到 /apify 前缀：
 *   /apify                   -> Dashboard
 *   /apify/store             -> Apify Store
 *   /apify/actors            -> Actors 列表
 *   /apify/actors/runs       -> Runs
 *   /apify/actors/tasks      -> Saved tasks
 *   /apify/actors/integrations
 *   /apify/my/actors / my/insights / my/messaging
 *   /apify/schedules / storage / proxy / billing / settings
 *   /apify/actors/:actorId/{input|information|runs|builds|integrations|monitoring|saved-tasks|issues|reviews}
 *
 * 侧栏结构（0.html 抓取）:
 *   [用户下拉] [搜索 ⌘K + 通知铃铛] [Get started 1/4] --- 分割线 ---
 *   Apify Store / Dashboard
 *   Actors / Runs / Saved tasks / Integrations / Schedules
 *   Development(可展开)
 *     └─ My Actors / Insights / Messaging
 *   -- Nav-spacer 弹性占位 --
 *   Proxy / Storage / Billing / Settings
 *   [用量卡] RAM / Usage / Upgrade to Starter
 *   --- 分割线 ---
 *   ⚡ Apify [帮助] [折叠]
 */

import { QuestionCircleOutlined } from '@ant-design/icons';
import { Suspense, useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import styled from 'styled-components';

import { useAuth } from '@/auth/client';
import { THEME, StrokeIcon, ICONS } from '@/components';
import PageLoader from '@/components/page-loader';
import { SideNavItem, SideSubItem, SideExpandItem, NavSection } from '@/components/SideNav';
import { RefineProvider } from '@/providers';

/* ================================================================
   容器
   ================================================================ */

import { Shell, Sidebar, SideTop, UserPill, NavActions, SearchBtn, NotifyBtn, Divider, SideNavScroll, NavSpacer, SideFooter, FooterActions, Main } from './styled';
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

  if (!loading && !user) return null;

  // Actors 主入口需要精确匹配（不能被 /apify/actors/runs 等误激活）
  function isActorsRoot() {
    if (!pathname.startsWith('/apify/actors')) return false;
    const rest = pathname.replace('/apify/actors', '');
    if (rest === '' || rest === '/') return true;
    if (rest.startsWith('/runs') || rest.startsWith('/tasks') || rest.startsWith('/integrations') ||
        rest.startsWith('/new')) return false;
    return true;
  }

  const initial = user?.username?.charAt(0).toUpperCase() || '?';

  return (
    <RefineProvider>
      <Shell>
        <Sidebar $collapsed={collapsed}>
          {/* 顶部：用户下拉 + 搜索 + 通知 */}
          <SideTop>
            <div style={{ position: 'relative' }}>
              <UserPill onClick={() => setUserMenuOpen(!userMenuOpen)}>
                <div className="avatar">{initial}</div>
                <div className="user-info">
                  <div className="user-name">{user?.username || '未登录'}</div>
                  <div className="user-plan">{user?.role === 'admin' ? 'Admin' : 'Personal'}</div>
                </div>
                <span className="chevron">
                  <StrokeIcon d={ICONS.chevronDown} />
                </span>
              </UserPill>
              {userMenuOpen && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100, background: THEME.bg, borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.12)', padding: 4, marginTop: 4 }}>
                  <div style={{ padding: '8px 12px', fontSize: 13, color: THEME.textMuted, borderBottom: `1px solid ${THEME.sep}` }}>{user?.email}</div>
                  <div onClick={() => { logout(); navigate('/login'); }} style={{ padding: '8px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 14, color: THEME.dangerText }}>
                  退出登录
                  </div>
                </div>
              )}
            </div>

            <NavActions>
              <SearchBtn type="button">
                <span className="left">
                  <StrokeIcon d={ICONS.search} />
                  <span>搜索...</span>
                </span>
                <span className="shortcut">
                  <StrokeIcon d={ICONS.cmd} size={12} />K
                </span>
              </SearchBtn>
              <NotifyBtn type="button" aria-label="通知">
                <StrokeIcon d={ICONS.bell} />
              </NotifyBtn>
            </NavActions>

          </SideTop>

          <Divider />

          {/* 中部：主导航 */}
          <SideNavScroll>
            <NavSection>
              <SideNavItem to="/apify/store" icon={<StrokeIcon d={ICONS.store} />} label="应用商店" />
              <SideNavItem to="/apify" icon={<StrokeIcon d={ICONS.dashboard} />} label="仪表盘" />
            </NavSection>

            <NavSection>
              <SideNavItem to="/apify/actors" icon={<StrokeIcon d={ICONS.actors} />} label="执行器" />
              <SideNavItem to="/apify/actors/runs" icon={<StrokeIcon d={ICONS.runs} />} label="运行记录" />
              <SideNavItem to="/apify/actors/tasks" icon={<StrokeIcon d={ICONS.tasks} />} label="保存的任务" />
              <SideNavItem to="/apify/actors/integrations" icon={<StrokeIcon d={ICONS.integrations} />} label="集成" />
              <SideNavItem to="/apify/schedules" icon={<StrokeIcon d={ICONS.schedules} />} label="定时任务" />
            </NavSection>

            <NavSection>
              <SideExpandItem icon={<StrokeIcon d={ICONS.code} />} label="开发" open={devOpen} onToggle={() => setDevOpen(!devOpen)}>
                <SideSubItem to="/apify/my/actors" icon={<StrokeIcon d={ICONS.lightbulb} />} label="我的执行器" />
                <SideSubItem to="/apify/my/insights" icon={<StrokeIcon d={ICONS.filter} />} label="洞察" />
                <SideSubItem to="/apify/my/messaging" icon={<StrokeIcon d={ICONS.chat} />} label="消息" />
              </SideExpandItem>
            </NavSection>
          </SideNavScroll>

          <NavSpacer />

          {/* 底部导航区 */}
          <SideFooter>
            <NavSection>
              <SideNavItem to="/apify/proxy" icon={<StrokeIcon d={ICONS.proxy} />} label="代理" />
              <SideNavItem to="/apify/storage" icon={<StrokeIcon d={ICONS.storage} />} label="存储" />
              <SideNavItem to="/apify/billing" icon={<StrokeIcon d={ICONS.billing} />} label="账单" />
              <SideNavItem to="/apify/settings" icon={<StrokeIcon d={ICONS.settings} />} label="设置" />
            </NavSection>

            <Divider />

            <FooterActions>
              <div className="footer-logo">
                <span style={{ fontSize: 14, fontWeight: 600, color: THEME.text }}>⚡ Apify</span>
              </div>
              <button className="footer-btn" title="帮助" type="button">
                <QuestionCircleOutlined />
              </button>
              <button className="footer-btn" title="折叠侧栏" type="button" onClick={() => setCollapsed(!collapsed)}>
                <StrokeIcon d={ICONS.collapse} />
              </button>
            </FooterActions>
          </SideFooter>
        </Sidebar>

        <Main>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </Main>
      </Shell>
    </RefineProvider>
  );
}
