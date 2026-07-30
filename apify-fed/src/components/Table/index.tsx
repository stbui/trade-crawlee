/**
 * 共享 Table 组件 — TableWrap / Tbl / TH / TD / TBody
 */
import styled from 'styled-components';

import { THEME } from '../theme';

export const TableWrap = styled.div`
  background: ${THEME.bg}; border: 1px solid ${THEME.border}; border-radius: 8px; overflow: hidden;
  margin: 0 2.4rem;
`;

export const Table = styled.table`
  position: relative; border-collapse: separate; border-spacing: 0; min-width: 100%;
`;

export const TH = styled.th`
  position: sticky; top: 0; z-index: 5;
  height: 4.571rem; padding: 0.914rem 0.8rem;
  background: ${THEME.bgMuted}; border-bottom: 1px solid ${THEME.sep};
  color: ${THEME.textMuted}; font-size: 1.371rem; font-weight: 400;
  text-align: left; white-space: nowrap; font-family: Inter, sans-serif;
  &:first-child { padding-left: 1.6rem; border-top-left-radius: 12px; }
  &:last-child { padding-right: 1.6rem; border-top-right-radius: 12px; }
  &.right { text-align: right; }
`;

export const THSort = styled.button`
  display: flex; align-items: center; gap: 0.4rem; border: 0; background: transparent;
  color: ${THEME.textMuted}; font-size: 1.371rem; font-weight: 400;
  cursor: pointer; padding: 0; font-family: Inter, sans-serif;
  &:hover { color: ${THEME.text}; }
  &.active { color: ${THEME.text}; svg { color: ${THEME.primary}; } }
`;

export const TBody = styled.tbody`
  tr:not(:first-child) td, tr:not(:first-child) th { border-top: 1px solid ${THEME.sep}; }
  tr:hover { background: ${THEME.hover}; }
`;

export const TD = styled.td`
  padding: 0.914rem 0.8rem; vertical-align: middle;
  font-size: 1.486rem; color: ${THEME.text};
  &:first-child { padding-left: 1.6rem; }
  &:last-child { padding-right: 1.6rem; }
  &.right { text-align: right; }
  &.muted { color: ${THEME.textMuted}; }
`;

export const THBody = styled.th`
  padding: 0.914rem 0.8rem; vertical-align: middle;
  &:first-child { padding-left: 1.6rem; }
  &:last-child { padding-right: 1.6rem; }
`;

export const CellLink = styled.a`
  color: ${THEME.primary}; text-decoration: none; cursor: pointer;
  &:hover { color: ${THEME.primaryHover}; }
`;

export const TableContainer = styled.div`width: 100%; > :last-child { width: 100%; }`;

export const StyledTable = styled.table`
  position: relative; border-collapse: separate; border-spacing: 0; min-width: 100%;
`;
