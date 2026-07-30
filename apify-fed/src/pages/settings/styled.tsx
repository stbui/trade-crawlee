import styled from 'styled-components';

import { THEME, StrokeIcon, ICONS } from '@/components';

export const T = THEME;

export const Page = styled.div`background: #fff; min-height: 100%; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; font-size: 16px; color: ${THEME.text};`;
export const PH = styled.div`padding: 1.829rem;`;
export const PHH = styled.h1`font-size: 2.286rem; line-height: 2.743rem; font-weight: 650; font-family: Inter, sans-serif; margin: 0;`;
export const PHD = styled.div`font-size: 1.371rem; line-height: 1.829rem; font-weight: 500; color: ${THEME.textMuted}; margin-top: 0.4rem;`;

type ApiTokenItem = { id: string; name: string; createdAt?: string; lastUsedAt?: string }

export const TabsW = styled.div`height: 4.571rem; display: flex; padding: 0.914rem 1.6rem; box-sizing: content-box; border-top: 1px solid ${THEME.sep}; border-bottom: 1px solid ${THEME.sep}; background: ${THEME.bgMuted};`;
export const TabList = styled.div`display: flex; gap: 0.4rem; overflow-x: auto; &::-webkit-scrollbar { display: none; }`;
export const TabI = styled.button<{ $a: boolean }>`
  display: inline-flex; align-items: center; gap: 0.4rem; flex-shrink: 0;
  cursor: pointer; height: 3.657rem; padding: 0 0.914rem; border-radius: 6px;
  background: ${p => p.$a ? THEME.bg : 'transparent'};
  border: 1px solid ${p => p.$a ? THEME.border : 'transparent'};
  color: ${p => p.$a ? THEME.text : THEME.textMuted};
  font-size: 1.371rem; font-weight: 600; font-family: Inter, sans-serif;
  transition: all 0.12s;
  &:hover { background: ${p => p.$a ? THEME.bg : THEME.chipBg}; color: ${THEME.text}; }
  .ti { display: flex; }
`;
export const Content = styled.div`padding: 0 2.4rem; max-width: 800px;`;
export const Sec = styled.div`padding-top: 2.4rem; margin-bottom: 2.4rem;`;
export const SecT = styled.h2`font-size: 1.829rem; font-weight: 600; color: ${THEME.text}; margin: 0 0 1.6rem;`;
export const Card = styled.div`background: ${THEME.bg}; border: 1px solid ${THEME.border}; border-radius: 8px; padding: 1.6rem; margin-bottom: 1.6rem;`;
export const Row = styled.div<{ $divider?: boolean }>`display: flex; justify-content: space-between; align-items: center; padding: 0.8rem 0; ${p => p.$divider ? `border-bottom: 1px solid ${THEME.border};` : ''}`;
export const Grid2 = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; @media (max-width: 600px) { grid-template-columns: 1fr; }`;
export const Field = styled.div`display: flex; flex-direction: column; gap: 0.4rem;`;
export const Lbl = styled.label`font-size: 1.2rem; font-weight: 500; color: ${THEME.textMuted};`;
export const Inp = styled.input`height: 32px; padding: 0 12px; border: 1px solid ${THEME.border}; border-radius: 6px; font-size: 1.4rem; font-family: Inter, sans-serif; color: ${THEME.text}; outline: none; width: 100%; box-sizing: border-box; &:focus { border-color: ${THEME.primary}; }`;
export const BtnP = styled.button`display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; color: #fff; background: ${THEME.primary}; font-size: 1.4rem; font-weight: 500; font-family: Inter, sans-serif; height: 36px; padding: 0 16px; border-radius: 6px; cursor: pointer; margin-top: 1.2rem; &:hover { background: ${THEME.primaryHover}; }`;
export const BtnSm = styled.button`display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; border: 1px solid ${THEME.border}; color: ${THEME.text}; background: ${THEME.bgMuted}; font-size: 1.2rem; font-weight: 500; height: 28px; padding: 0 10px; border-radius: 6px; cursor: pointer; &:hover { background: #e8e8e8; }`;
export const BtnD = styled.button`display: inline-flex; align-items: center; justify-content: center; border: 1px solid ${THEME.border}; color: ${THEME.dangerText}; background: ${THEME.bg}; font-size: 1.4rem; font-weight: 500; font-family: Inter, sans-serif; height: 36px; padding: 0 16px; border-radius: 6px; cursor: pointer; &:hover { background: ${THEME.dangerBg}; }`;
export const Code = styled.div`background: ${THEME.bgMuted}; border: 1px solid ${THEME.border}; border-radius: 6px; padding: 0.8rem 1rem; font-family: 'IBM Plex Mono', monospace; font-size: 1.2rem; word-break: break-all; margin-top: 0.8rem; display: flex; align-items: center; justify-content: space-between; gap: 0.8rem;`;
export const CodeText = styled.span`flex: 1; overflow: hidden; text-overflow: ellipsis;`;
export const IconBtn = styled.button`background: none; border: none; cursor: pointer; color: ${THEME.textMuted}; padding: 0.2rem; display: inline-flex; align-items: center; &:hover { color: ${THEME.primary}; }`;
export const TokenCard = styled.div`background: ${THEME.bg}; border: 1px solid ${THEME.border}; border-radius: 8px; padding: 1.2rem; margin-bottom: 0.8rem; display: flex; align-items: center; gap: 1rem;`;
export const TokenMeta = styled.div`flex: 1;`;
export const TokenName = styled.div`font-size: 1.4rem; font-weight: 600; color: ${THEME.text};`;
export const TokenStatus = styled.div`font-size: 1.2rem; color: ${THEME.textMuted}; margin-top: 2px;`;
export const Tag = styled.span<{ $bg: string; $color: string }>`display: inline-flex; padding: 0.2rem 0.6rem; border-radius: 4px; font-size: 1.1rem; font-weight: 500; background: ${p => p.$bg}; color: ${p => p.$color};`;

// ── Inline-style extracted components ──
export const MaxWidthWrap = styled.div`max-width:600px;`;
export const LoadingCentered = styled.div`text-align:center;padding:6rem 0;`;
export const SmallLoading = styled.div`text-align:center;padding:2rem;`;
export const FlexRow8 = styled.div`padding:8px 0;`;
export const FlexRow8Border = styled.div`padding:8px 0;border-bottom:1px solid #f0f0f0;`;
export const TokenBox = styled.div`background:#f0f0f0;border-radius:6px;padding:4px 8px;font-family:monospace;font-size:12px;max-width:200px;overflow:hidden;text-overflow:ellipsis;`;
export const CreatedTokenBox = styled.div`background:#f5f5f5;border-radius:6px;padding:12px 16px;font-family:monospace;font-size:13px;word-break:break-all;`;

export const TABS = [
  { p: '', label: '账户', icon: <StrokeIcon d={ICONS.user} /> },
  { p: 'security', label: '安全', icon: <StrokeIcon d={ICONS.lock} /> },
  { p: 'integrations', label: '集成', icon: <StrokeIcon d={ICONS.integrations} /> },
  { p: 'organizations', label: '组织', icon: <StrokeIcon d={ICONS.org} /> },
  { p: 'notifications', label: '通知', icon: <StrokeIcon d={ICONS.bell} /> },
  { p: 'referrals', label: '邀请', icon: <StrokeIcon d={ICONS.gift} /> },
];

