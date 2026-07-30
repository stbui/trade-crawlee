import { NavLink } from 'react-router';
import styled from 'styled-components';

export const Shell = styled.div`
  display: flex; width: 100%; height: 100vh; min-width: 0;
  background: #fff; color: #171717;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen-Sans, Ubuntu, Cantarell, sans-serif;
  font-size: 14px; line-height: 20px;
`;

export const Sidebar = styled.aside<{ $collapsed: boolean }>`
  width: ${p => (p.$collapsed ? '52px' : '224px')};
  min-width: ${p => (p.$collapsed ? '52px' : '224px')};
  display: flex; flex-direction: column;
  background: #fff;
  border-right: 1px solid #eaeaea;
  overflow: hidden;
  transition: width 0.2s;
`;

/* ================================================================
   顶部：用户下拉 + 搜索 + 通知 + Get started
   ================================================================ */

export const SideTop = styled.div`
  padding: 12px 12px 8px;
  flex-shrink: 0;
`;

export const UserPill = styled.div`
  display: flex; align-items: center; gap: 10px;
  padding: 6px 8px;
  border-radius: 8px;
  cursor: pointer;
  .avatar {
    width: 32px; height: 32px; border-radius: 50%;
    background: #262626; color: #fff;
    display: flex; align-items: center; justify-content: center;
    font-size: 14px; flex-shrink: 0; overflow: hidden;
  }
  .user-info { flex: 1; min-width: 0; }
  .user-name { font-size: 14px; font-weight: 600; color: #171717; line-height: 1.3; }
  .user-plan { font-size: 12px; color: #919191; line-height: 1.3; }
  .chevron { color: #919191; font-size: 14px; }
  &:hover { background: #f2f2f2; }
`;

export const NavActions = styled.div`
  display: flex; align-items: center; margin-top: 8px; gap: 4px;
`;

export const SearchBtn = styled.button`
  flex: 1; display: flex; align-items: center; justify-content: space-between;
  padding: 6px 8px; border: 1px solid #d6d6d6; border-radius: 8px;
  background: #fff; cursor: pointer; color: #919191; font-size: 13px;
  .left { display: flex; align-items: center; gap: 6px; }
  .shortcut { font-size: 10px; padding: 1px 5px; border-radius: 4px; background: #eaeaea; color: #666; display: flex; align-items: center; gap: 2px; }
  &:hover { border-color: #bababa; }
`;

export const NotifyBtn = styled.button`
  width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;
  border-radius: 6px; border: none; background: transparent; cursor: pointer;
  font-size: 16px; color: #919191; flex-shrink: 0;
  &:hover { background: #f2f2f2; color: #333; }
`;

export const GettingStarted = styled(NavLink)`
  display: block; margin: 10px 0 4px; padding: 6px 8px;
  text-decoration: none; border-radius: 8px; cursor: pointer;
  .gs-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .gs-label { font-size: 13px; font-weight: 500; color: #171717; display: flex; align-items: center; gap: 6px; }
  .gs-steps { font-size: 12px; color: #919191; }
  .gs-bar { height: 3px; background: #eaeaea; border-radius: 2px; overflow: hidden; }
  .gs-fill { height: 100%; width: 25%; background: #262626; border-radius: 2px; }
  &:hover { background: #f2f2f2; }
`;

/* ================================================================
   主导航 — 使用共享 side-nav 组件
   ================================================================ */

export const Divider = styled.div`
  margin: 6px 12px; border-top: 1px solid #eaeaea;
`;

export const SideNavScroll = styled.div`
  flex: 1; overflow-y: auto; padding: 4px 0;
`;

export const NavSpacer = styled.div`
  flex: 0 0 auto; min-height: 8px;
`;

/* ================================================================
   底部区域
   ================================================================ */

export const SideFooter = styled.div`
  padding: 4px 0; flex-shrink: 0;
`;

export const FooterActions = styled.div`
  display: flex; align-items: center; padding: 6px 12px;
  .footer-logo { flex: 1; }
  .footer-btn {
    width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;
    border-radius: 6px; border: none; background: transparent; cursor: pointer; font-size: 16px; color: #919191;
    &:hover { background: #f2f2f2; color: #333; }
  }
`;

export const Main = styled.main`
  flex: 1; overflow-y: auto; min-width: 0;
  background: #fff;
`;

/* ================================================================
   主组件
   ================================================================ */

