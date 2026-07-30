/**
 * 通用分页组件 — Footer + Items per page + Go-to-page + 页码区间
 */
import { useState } from 'react';
import styled from 'styled-components';

import { StrokeIcon, ICONS } from '../icons';
import { THEME, PAGE_SIZES, pageRange } from '../theme';

/* ── 样式 ── */

export const PaginationFooter = styled.div`
  display: flex; align-items: center; justify-content: space-between;
`;
const BtnSmall = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  border: 1px solid ${THEME.border}; color: ${THEME.text}; background: ${THEME.bgMuted};
 padding: 0 8px; border-radius: 6px; cursor: pointer;
  &:hover { background: #e8e8e8; }
  &:disabled { color: #ccc; cursor: default; }
`;
const PageBtns = styled.div`display: inline-flex; gap: 0.4rem;`;
const PageBtn = styled.button<{ $cur?: boolean }>`
  padding: 0; min-width: 28px; border-radius: 6px; border: none;
  background: ${p => p.$cur ? THEME.primary : 'transparent'};
  color: ${p => p.$cur ? '#fff' : THEME.text};
  cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  &:hover { background: ${p => p.$cur ? THEME.primaryHover : THEME.chipBg}; }
  &:disabled { color: #ccc; cursor: default; background: transparent; }
`;
const GoToWrap = styled.div`
  display: flex; align-items: center; gap: 0.4rem; color: ${THEME.textMuted};
  input { width: 4rem; border: 1px solid ${THEME.border}; border-radius: 6px; text-align: center;  color: ${THEME.text}; outline: none; &:focus { border-color: ${THEME.primary}; } }
`;
const Select = styled.select`
  border: 1px solid ${THEME.border}; border-radius: 6px;
  background: ${THEME.bgMuted}; 
  color: ${THEME.text}; padding: 0 8px; cursor: pointer;
`;

/* ── 接口 ── */

export interface PaginationProps {
  pageNum: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}

/* ── 组件 ── */

export function Pagination({ pageNum, pageSize, total, onPageChange, onPageSizeChange }: PaginationProps) {
  const [goToVal, setGoToVal] = useState('');
  const safePage = pageNum > total ? total : pageNum;

  const handleGoTo = () => {
    const n = parseInt(goToVal, 10);
    if (n >= 1 && n <= total) { onPageChange(n); setGoToVal(''); }
  };

  return (
    <PaginationFooter>
      <div style={{  color: THEME.textMuted, display: 'flex', alignItems: 'center', gap: 8 }}>
        每页条数：
        <Select value={pageSize} onChange={e => onPageSizeChange(Number(e.target.value))}>
          {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
        <GoToWrap>
          跳转到：
          <input
            type="text" value={goToVal}
            onChange={e => setGoToVal(e.target.value.replace(/\D/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') handleGoTo(); }}
            placeholder={`${safePage}`}
          />
          <BtnSmall onClick={handleGoTo} disabled={!goToVal}>Go</BtnSmall>
        </GoToWrap>

        <PageBtns>
          <PageBtn disabled={safePage <= 1} onClick={() => onPageChange(safePage - 1)}>
            <StrokeIcon d={ICONS.chevronRight} style={{ transform: 'rotate(180deg)' }} />
          </PageBtn>
          {pageRange(safePage, total).map((p, i) =>
            p === -1
              ? <PageBtn key={`e-${i}`} disabled style={{ cursor: 'default' }}>…</PageBtn>
              : <PageBtn key={p} $cur={p === safePage} onClick={() => onPageChange(p)}>{p}</PageBtn>,
          )}
          <PageBtn disabled={safePage >= total} onClick={() => onPageChange(safePage + 1)}>
            <StrokeIcon d={ICONS.chevronRight} />
          </PageBtn>
        </PageBtns>
      </div>
    </PaginationFooter>
  );
}
