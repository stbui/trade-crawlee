/**
 * 仪表盘页面样式
 */
import styled from 'styled-components';

import { THEME } from '@/components';

const T = THEME;

export const Page = styled.div`background:${T.bgMuted};min-height:100%;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;font-size:16px;color:${T.text};`;

export const Content = styled.div`padding:2.4rem;`;

export const Row = styled.div`
  display:grid;grid-template-columns:1fr 1fr;gap:2.4rem;margin-bottom:2.4rem;
  @media(max-width:900px){grid-template-columns:1fr;}
`;

export const Card = styled.div`background:${T.bg};border:1px solid ${T.border};border-radius:8px;overflow:hidden;`;

export const CardHead = styled.div`
  display:flex;align-items:center;justify-content:space-between;
  padding:1.2rem 1.6rem;border-bottom:1px solid ${T.sep};font-size:1.6rem;font-weight:500;
`;

export const CardBody = styled.div`padding:1.2rem 1.6rem;`;

export const RVItem = styled.a`
  display:flex;align-items:center;justify-content:space-between;
  padding:1rem 0;border-bottom:1px solid ${T.sep};text-decoration:none;color:${T.text};cursor:pointer;
  &:hover{color:${T.primary};}&:last-child{border-bottom:none;}
`;

export const RVIcon = styled.div`
  width:36px;height:36px;border-radius:8px;background:${T.chipBg};
  display:flex;align-items:center;justify-content:center;color:${T.textMuted};flex-shrink:0;margin-right:1rem;
`;

export const RVText = styled.div`flex:1;min-width:0;`;

export const RVTitle = styled.div`font-size:1.4rem;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;

export const RVSub = styled.div`font-size:1.2rem;color:${T.textMuted};`;

export const TokenItem = styled.div`display:flex;align-items:center;justify-content:space-between;padding:0.6rem 0;`;

export const Section = styled.section`margin-bottom:2.4rem;`;

export const SectionHead = styled.div`display:flex;align-items:center;justify-content:space-between;margin-bottom:1.2rem;`;

export const SectionTitle = styled.div`font-size:1.6rem;font-weight:600;`;

export const ActorGrid = styled.div`display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1.2rem;`;

export const ActorCard = styled.a`
  display:flex;flex-direction:column;gap:1rem;padding:1.6rem;
  background:${T.bg};border:1px solid ${T.border};border-radius:8px;text-decoration:none;color:${T.text};cursor:pointer;
  &:hover{border-color:${T.primary};}
`;

export const ActAvatar = styled.img`width:40px;height:40px;border-radius:8px;flex-shrink:0;background:${T.chipBg};`;

export const ActAvatarFallback = styled.div`
  width:40px;height:40px;border-radius:8px;flex-shrink:0;background:${T.chipBg};
  display:flex;align-items:center;justify-content:center;font-size:2rem;color:${T.textMuted};
`;

export const ActDesc = styled.p`
  font-size:1.2rem;color:${T.textMuted};margin:0;line-height:1.6;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
`;

export const RunsTabs = styled.div`display:flex;gap:0;margin-bottom:1.2rem;border-bottom:1px solid ${T.sep};`;

export const RunsTab = styled.button<{$a:boolean}>`
  padding:0.8rem 1.2rem;font-size:1.371rem;font-weight:${p=>p.$a?600:500};
  color:${p=>p.$a?T.text:T.textMuted};background:none;border:none;
  border-bottom:2px solid ${p=>p.$a?T.text:'transparent'};cursor:pointer;margin-bottom:-1px;
  &:hover{color:${T.text};}
`;

export const RunsTbl = styled.table`width:100%;border-collapse:separate;border-spacing:0;font-size:1.371rem;`;

export const RunsTH = styled.th`
  padding:0.914rem 0.8rem;background:${T.bgMuted};border-bottom:1px solid ${T.sep};
  color:${T.textMuted};font-weight:400;text-align:left;
  &:first-child{padding-left:1.6rem;border-top-left-radius:8px;}
  &:last-child{padding-right:1.6rem;border-top-right-radius:8px;}
`;

export const RunsTD = styled.td`
  padding:0.914rem 0.8rem;border-bottom:1px solid ${T.sep};
  &:first-child{padding-left:1.6rem;}&:last-child{padding-right:1.6rem;}
  &.m{color:${T.textMuted};}
`;

export const EmptyBox = styled.div`padding:2rem;text-align:center;color:${T.textMuted};font-size:1.2rem;`;

export const TokenActions = styled.div`display:flex;gap:0.4rem;`;

export const NoActors = styled.div`padding:2rem;color:${T.textMuted};`;

export const StatusBadge = styled.span<{$bg:string;$c:string}>`
  display:inline-flex;align-items:center;gap:0.4rem;
  padding:0.4rem 0.6rem;border-radius:4px;
  background:${p=>p.$bg};color:${p=>p.$c};
  font-size:1.2rem;font-weight:500;
`;

export const ActorInfo = styled.div`
  display:flex;align-items:center;gap:1rem;
`;

export const ActorAvatarSm = styled.div`
  width:30px;height:30px;border-radius:6px;background:${T.chipBg};
  display:flex;align-items:center;justify-content:center;font-size:1.4rem;color:${T.textMuted};
`;

export const ActorMeta = styled.div`font-size:1.2rem;color:${T.textMuted};`;

export const RunTime = styled.div`
  & > div:first-child{font-size:1.371rem;}
  & > div:last-child{font-size:1.2rem;}
`;
