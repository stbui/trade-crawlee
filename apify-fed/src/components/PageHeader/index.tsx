/**
 * PageHeader — 标准页面头部
 */
import styled from 'styled-components';

import { THEME } from '../theme';

export const PageHeader = styled.div`
  padding: 1.829rem;
`;

export const PageHeaderMain = styled.div`
  display: flex; flex-direction: column; align-items: flex-start; gap: 1.2rem;
`;

export const PageHeaderTopRow = styled.div`
  display: flex; justify-content: space-between; align-items: center; align-self: stretch;
`;

export const PageHeaderHeading = styled.h1`
  font-size: 2.286rem; line-height: 2.743rem; font-weight: 650;
  font-family: Inter, sans-serif; margin: 0; color: ${THEME.text};
`;

export const PageHeaderDesc = styled.div`
  font-size: 1.371rem; line-height: 1.829rem; font-weight: 500;
  color: ${THEME.textMuted}; font-family: Inter, sans-serif;
  a { color: ${THEME.primary}; text-decoration: none; &:hover { text-decoration: underline; } }
`;

export const BtnSecondary = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  border: 1px solid ${THEME.border}; color: ${THEME.text}; background: ${THEME.bgMuted};
  font-size: 1.6rem; font-weight: 500; font-family: Inter, sans-serif;
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  &:hover { background: #e8e8e8; }
`;

export const BtnPrimary = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  border: 1px solid transparent; color: #fff; background: ${THEME.primary};
  font-size: 1.6rem; font-weight: 500; font-family: Inter, sans-serif;
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  &:hover { background: ${THEME.primaryHover}; }
`;

export const BtnSmall = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  border: 1px solid ${THEME.border}; color: ${THEME.text}; background: ${THEME.bgMuted};
  font-size: 1.371rem; font-weight: 500; font-family: Inter, sans-serif;
  height: 28px; padding: 0 8px; border-radius: 6px; cursor: pointer;
  &:hover { background: #e8e8e8; }
  &:disabled { color: #ccc; cursor: default; }
`;

export const BtnGhost = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  border: 1px solid transparent; color: ${THEME.text}; background: transparent;
  font-size: 1.6rem; font-weight: 500; font-family: Inter, sans-serif;
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  &:hover { background: ${THEME.chipBg}; }
  &:disabled { color: #ccc; background: transparent; cursor: default; }
`;
