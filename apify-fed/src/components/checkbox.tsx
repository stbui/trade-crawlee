/**
 * 复选框 — 支持 checked 状态的 CBox
 */
import styled from 'styled-components';

import { THEME } from './theme';

export const CBox = styled.div<{ $checked?: boolean }>`
  width: 16px; height: 16px;
  border: 1px solid ${p => p.$checked ? THEME.primary : THEME.border};
  border-radius: 4px;
  background: ${p => p.$checked ? THEME.primary : THEME.bg};
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
  &::after {
    content: '';
    display: ${p => p.$checked ? 'block' : 'none'};
    width: 4px; height: 8px;
    border: solid #fff; border-width: 0 2px 2px 0;
    transform: rotate(45deg); margin-top: -1px;
  }
`;
