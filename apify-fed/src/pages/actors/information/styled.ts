import styled from 'styled-components';

import { THEME } from '@/components';

export const T = THEME;

const theme = THEME;
export const STYLED_C = theme;

/* ================================================================
   样式
   ================================================================ */

export const Container = styled.div`max-width:1200px;`;
export const Controls = styled.div`display:flex;align-items:center;justify-content:space-between;margin-bottom:1.6rem;`;
export const VersionSelect = styled.div`
  display:flex;align-items:center;gap:0.8rem;font-size:1.371rem;color:${theme.textMuted};
  select{height:30px;border:1px solid ${theme.border};border-radius:6px;padding:0 0.8rem;font-size:1.371rem;font-family:Inter,sans-serif;}
`;
export const SwitchGroup = styled.div`display:flex;gap:0.4rem;`;
export const SwitchBtn = styled.button<{ $active: boolean }>`
  height:28px;padding:0 12px;border-radius:6px;border:1px solid ${p=>p.$active?theme.border:'transparent'};
  background:${p=>p.$active?theme.bg:theme.bgMuted};color:${p=>p.$active?theme.text:theme.textMuted};
  font-size:1.371rem;font-weight:500;font-family:Inter,sans-serif;cursor:pointer;
  &:hover{color:${theme.text};}
`;
export const ContentArea = styled.div`display:flex;gap:2.4rem;`;

export const TOCNav = styled.nav`
  width:200px;flex-shrink:0;position:sticky;top:1.6rem;align-self:flex-start;
  max-height:calc(100vh - 200px);overflow-y:auto;
`;
export const TOCList = styled.div`display:flex;flex-direction:column;gap:0.2rem;`;
export const TOCLink = styled.button<{ $active?: boolean; $depth: number }>`
  font-size:1.3rem;line-height:1.5;color:${p=>p.$active?theme.primary:theme.textMuted};
  text-align:left;background:none;border:none;cursor:pointer;padding:0.2rem 0 0.2rem ${p=>p.$depth*1.2}rem;
  display:block;width:100%;font-family:Inter,sans-serif;
  &:hover{color:${theme.text};}
`;

export const MarkdownBody = styled.div`
  flex:1;min-width:0;font-size:1.5rem;line-height:1.8;color:#333;
  h1,h2,h3,h4{color:${theme.text};margin-top:2.4rem;margin-bottom:1rem;font-weight:600;scroll-margin-top:1.6rem;}
  h1{font-size:2.4rem;border-bottom:1px solid ${theme.border};padding-bottom:0.6rem;}
  h2{font-size:1.8rem;} h3{font-size:1.6rem;}
  p{margin-bottom:1.2rem;}
  a{color:${theme.primary};text-decoration:none;&:hover{text-decoration:underline;}}
  code{background:${theme.bgMuted};padding:0.2rem 0.5rem;border-radius:3px;font-size:1.3rem;font-family:'IBM Plex Mono',monospace;}
  pre{background:#1e1e1e;color:#d4d4d4;padding:1.2rem;border-radius:6px;overflow-x:auto;margin-bottom:1.2rem;
    code{background:transparent;padding:0;color:inherit;font-size:1.3rem;}}
  blockquote{border-left:3px solid ${theme.primary};padding:0.5rem 1.2rem;margin:1.2rem 0;color:${theme.textMuted};background:${theme.bgMuted};border-radius:0 6px 6px 0;}
  ul,ol{padding-left:2.4rem;margin-bottom:1.2rem;}
  li{margin-bottom:0.4rem;}
  img{max-width:100%;border-radius:6px;margin:1.2rem 0;}
  table{width:100%;border-collapse:collapse;margin:1.2rem 0;font-size:1.3rem;}
  th{background:${theme.bgMuted};padding:0.6rem 1rem;border:1px solid ${theme.border};text-align:left;font-weight:600;}
  td{padding:0.6rem 1rem;border:1px solid ${theme.border};}
  hr{border:none;border-top:1px solid ${theme.border};margin:2rem 0;}
  strong{font-weight:600;}
`;

export const ChangelogCard = styled.div`
  background:${theme.bg};border:1px solid ${theme.border};border-radius:8px;padding:1.6rem;margin-bottom:1.2rem;
`;
export const ChangelogVersion = styled.div`
  font-size:1.4rem;font-weight:600;color:${theme.text};margin-bottom:0.4rem;
`;
export const ChangelogMeta = styled.div`
  font-size:1.2rem;color:${theme.textMuted};margin-bottom:0.6rem;
`;

/* ================================================================
   简易 Markdown 渲染器
   ================================================================ */

