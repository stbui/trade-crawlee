/**
 * 共享筛选组件 — SearchBox / FilterBtn / DataCount
 */
import styled from 'styled-components';

import { THEME } from '../theme';

export const FilterRow = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding: 1.2rem 2.4rem 0.8rem;
`;

export const FilterLeft = styled.div`
  display: flex; align-items: center; gap: 0.8rem;
`;

export const SearchBox = styled.div`
  position: relative; display: flex; align-items: center;
  svg { position: absolute; left: 10px; color: ${THEME.textSubtle}; z-index: 1; }
  input {
    height: 32px; padding: 0 12px 0 32px; border: 1px solid ${THEME.border};
    border-radius: 6px; background: ${THEME.bgMuted}; font-size: 1.6rem;
    font-family: Inter, sans-serif; color: ${THEME.text}; outline: none; width: 240px;
    &::placeholder { color: ${THEME.textMuted}; }
    &:focus { border-color: ${THEME.primary}; }
  }
`;

export const FilterBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  border: 1px solid ${THEME.border}; color: ${THEME.text}; background: ${THEME.bgMuted};
  font-size: 1.6rem; font-weight: 500; font-family: Inter, sans-serif;
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  &:hover { background: #e8e8e8; }
`;

export const DataCount = styled.div`
  font-size: 1.6rem; font-weight: 600; color: ${THEME.textMuted};
`;

export const EmptyState = styled.div`
  padding: 6rem 2.4rem; text-align: center; color: ${THEME.textMuted}; font-size: 1.6rem;
`;
