/**
 * 代理页面样式（仅保留布局类样式，antd 组件替换的样式已移除）
 */
import styled from 'styled-components';

import { THEME } from '@/components';

const T = THEME;

/** 页面容器 */
export const Page = styled.div`
  background: #fff; min-height: 100%;
  font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: 16px; color: ${T.text};
`;

/** 日期行 */
export const DateRow = styled.div`
  display: flex; align-items: center; gap: 0.8rem;
  padding-top: 2rem; margin-bottom: 2rem;
`;

/** 用量变体选择行 */
export const VariantRow = styled.div`
  display: flex; gap: 1rem; margin-bottom: 1.6rem;
`;

/** 内容区 */
export const ContentArea = styled.div`
  padding: 0 2.4rem;
`;
