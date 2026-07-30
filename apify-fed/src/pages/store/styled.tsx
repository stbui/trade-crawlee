import styled from 'styled-components';

import { THEME } from '@/components';

export const T = THEME;

export const Page = styled.div`background: #fff; min-height: 100%; font-size: 16px; color: ${T.text};`;
export const Header = styled.div`padding: 2.4rem 2.4rem 0;`;
export const HeaderTitle = styled.h1`font-size: 2.4rem; font-weight: 650; margin: 0;`;
export const HeaderDesc = styled.p`font-size: 1.4rem; color: ${T.textMuted}; margin: 0.4rem 0 0;`;

export const Bar = styled.div`
  display: flex; align-items: center; gap: 1rem;
  padding: 1.6rem 2.4rem; flex-wrap: wrap;
  justify-content: space-between;
`;
export const BarLeft = styled.div`display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap;`;

export const SearchInput = styled.input`
  height: 36px; padding: 0 12px 0 36px;
  border: 1px solid ${T.border}; border-radius: 8px;
  background: #f5f5f5; font-size: 1.4rem;
  width: 260px; outline: none;
  &::placeholder { color: #bbb; }
  &:focus { border-color: ${T.primary}; background: #fff; }
`;

export const CatBtn = styled.button<{ $active: boolean }>`
  height: 32px; padding: 0 14px;
  border: 1px solid ${p => p.$active ? T.primary : T.border};
  border-radius: 6px;
  background: ${p => p.$active ? '#f0f5ff' : '#f5f5f5'};
  color: ${p => p.$active ? T.primary : T.text};
  font-size: 1.3rem; font-weight: 500;
  cursor: pointer; white-space: nowrap;
  &:hover { border-color: ${T.primary}; }
`;

export const SortSelect = styled.select`
  height: 32px; padding: 0 8px;
  border: 1px solid ${T.border}; border-radius: 6px;
  background: #f5f5f5; font-size: 1.3rem;
  cursor: pointer;
`;

export const Grid = styled.div`
  padding: 0 2.4rem 2.4rem;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 1.2rem;
`;

export const Card = styled.div`
  display: flex; flex-direction: column; gap: 0.8rem;
  padding: 1.6rem;
  background: #fff; border: 1px solid ${T.border};
  border-radius: 12px; cursor: pointer;
  transition: all 0.15s;
  &:hover { border-color: ${T.primary}; box-shadow: 0 2px 8px rgba(36,109,255,0.06); }
`;

export const CardTop = styled.div`display: flex; align-items: flex-start; gap: 1rem;`;
export const Avatar = styled.div<{ $bg: string }>`
  width: 44px; height: 44px; border-radius: 10px;
  background: ${p => p.$bg}; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 1.8rem;
`;
export const CardInfo = styled.div`flex: 1; min-width: 0;`;
export const CardName = styled.div`font-size: 1.5rem; font-weight: 600;`;
export const CardId = styled.div`font-size: 1.1rem; color: ${T.textMuted};`;

export const CardDesc = styled.p`
  font-size: 1.2rem; color: #666; margin: 0;
  line-height: 1.5;
  display: -webkit-box; -webkit-line-clamp: 2;
  -webkit-box-orient: vertical; overflow: hidden;
`;

export const CardFooter = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding-top: 0.8rem; border-top: 1px solid ${T.sep};
  margin-top: auto;
`;

export const RunBtn = styled.button`
  display: flex; align-items: center; justify-content: center; gap: 0.4rem;
  width: 100%; margin-top: 0.4rem;
  height: 34px; border: none; border-radius: 8px;
  background: ${T.primary}; color: #fff;
  font-size: 1.3rem; font-weight: 500; cursor: pointer;
  &:hover { opacity: 0.9; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

export const EmptyStateMsg = styled.div`
  grid-column: 1 / -1; text-align: center; padding: 4rem;
  color: ${T.textMuted}; font-size: 1.4rem;
`;

export const SearchWrap = styled.div`position: relative;`;

export const BADGE_COLORS: Record<string, string> = {
  scraper: '#246dff', crawler: '#22b455', api: '#d48806',
  automation: '#722ed1', custom: '#999',
};

export const CATEGORY_LABELS: Record<string, string> = {
  All: '全部', scraper: '爬虫', crawler: '抓取',
  api: 'API', automation: '自动化', custom: '自定义',
};

