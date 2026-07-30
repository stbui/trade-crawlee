/**
 * Actor Source 页样式组件
 */

import styled from 'styled-components';

import { THEME } from '@/components';

const T = THEME;

export const TopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid ${T.border};
  background: ${T.bg};
  gap: 1.2rem;
  padding-bottom: 12px;
`;

export const TopBarLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 1.2rem;
  min-width: 0;
`;

export const TopBarRight = styled.div`
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-shrink: 0;
`;

export const EditorBox = styled.div`
  flex: 1;
  display: flex;
  overflow: hidden;
  background: ${T.bg};
`;
