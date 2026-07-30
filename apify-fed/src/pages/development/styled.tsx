import styled from 'styled-components';

import { THEME } from '@/components';
export const T = THEME;

export const Page = styled.div`background:#fff;min-height:100%;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;font-size:16px;color:${T.text};`;
export const PH = styled.div`padding:1.829rem;`;
export const PHTR = styled.div`display:flex;justify-content:space-between;align-items:center;`;
export const PHH = styled.h1`font-size:2.286rem;line-height:2.743rem;font-weight:650;font-family:Inter,sans-serif;margin:0;`;
export const PHD = styled.div`font-size:1.371rem;color:${T.textMuted};margin-top:0.4rem;`;
export const 筛选Bar = styled.div`padding:0 2.4rem;display:flex;align-items:center;justify-content:space-between;margin-bottom:0.8rem;`;
export const 筛选Left = styled.div`display:flex;align-items:center;gap:0.8rem;`;
export const SearchBox = styled.div`position:relative;display:flex;align-items:center;svg{position:absolute;left:10px;color:${T.textSubtle};z-index:1;}input{height:32px;padding:0 12px 0 32px;border:1px solid ${T.border};border-radius:6px;background:${T.bgMuted};font-size:1.6rem;font-family:Inter,sans-serif;color:${T.text};outline:none;width:260px;&::placeholder{color:${T.textSubtle}}&:focus{border-color:${T.primary}}}`;
export const 筛选Btn = styled.button`display:inline-flex;align-items:center;gap:0.4rem;height:30px;padding:0 10px;border:1px solid ${T.border};border-radius:6px;background:${T.bgMuted};color:${T.text};font-size:1.371rem;font-weight:500;cursor:pointer;&:hover{background:#e8e8e8;}`;
export const DataCount = styled.div`font-weight:600;font-size:1.6rem;color:${T.textMuted};`;
export const TW = styled.div`margin:0 2.4rem;background:${T.bg};border:1px solid ${T.border};border-radius:8px;overflow:hidden;`;
export const Tbl = styled.table`position:relative;border-collapse:separate;border-spacing:0;min-width:100%;`;
export const TH = styled.th`position:sticky;top:0;z-index:5;height:4.571rem;padding:0.914rem 0.8rem;background:${T.bgMuted};border-bottom:1px solid ${T.sep};color:${T.textMuted};font-size:1.371rem;font-weight:400;text-align:left;white-space:nowrap;font-family:Inter,sans-serif;&:first-child{padding-left:1.6rem;border-top-left-radius:12px;}&:last-child{padding-right:1.6rem;border-top-right-radius:12px;}&.r{text-align:right;}`;
export const TBody = styled.tbody`tr:not(:first-child) td{border-top:1px solid ${T.sep};}tr:hover{background:${T.hover};}`;
export const TD = styled.td`padding:0.914rem 0.8rem;vertical-align:middle;font-size:1.486rem;color:${T.text};&:first-child{padding-left:1.6rem;}&:last-child{padding-right:1.6rem;}&.r{text-align:right;}&.m{color:${T.textMuted};}`;
export const CellL = styled.a`color:${T.primary};text-decoration:none;cursor:pointer;&:hover{color:#1a5ae0;}`;
export const SortBtn = styled.button`display:flex;align-items:center;gap:0.4rem;border:0;background:transparent;color:${T.textMuted};font-size:1.371rem;font-weight:400;cursor:pointer;padding:0;font-family:Inter,sans-serif;&:hover{color:${T.text};}&.active{color:${T.text};svg{color:${T.primary};}}`;
export const BtnP = styled.button`display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;border:1px solid transparent;color:#fff;background:${T.primary};font-size:1.6rem;font-weight:500;font-family:Inter,sans-serif;height:32px;padding:0 12px;border-radius:6px;cursor:pointer;&:hover{background:#1a5ae0;}`;
export const BtnS = styled.button`display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;border:1px solid ${T.border};color:${T.text};background:${T.bgMuted};font-size:1.6rem;font-weight:500;font-family:Inter,sans-serif;height:32px;padding:0 12px;border-radius:6px;cursor:pointer;&:hover{background:#e8e8e8;}`;
export const PillWrap = styled.div`display:flex;align-items:center;gap:0.8rem;cursor:pointer;`;
export const Avatar = styled.img`width:30px;height:30px;border-radius:8px;flex-shrink:0;background:${T.chipBg};`;
export const AvatarPh = styled.div`width:30px;height:30px;border-radius:8px;flex-shrink:0;background:${T.chipBg};display:flex;align-items:center;justify-content:center;font-size:1.6rem;color:${T.textMuted};`;
export const OwnBadge = styled.span`display:inline-flex;align-items:center;gap:0.2rem;padding:0.1rem 0.4rem;border-radius:4px;font-size:1.1rem;font-weight:500;color:${T.text};background:${T.bg};box-shadow:inset 0 0 0 1px ${T.border};`;

