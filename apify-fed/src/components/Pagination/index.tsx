/**
 * 通用分页组件 — Footer + Items per page + Go-to-page + 页码区间
 */
import { useState } from 'react';

import { StrokeIcon, ICONS } from '../icons';
import { PAGE_SIZES, pageRange } from '../theme';
import { cn } from '../lib/cn';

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
    <div className="flex items-center justify-between">
      <div style={{ color: '#999', display: 'flex', alignItems: 'center', gap: 8 }}>
        每页条数：
        <select
          value={pageSize}
          onChange={e => onPageSizeChange(Number(e.target.value))}
          className="cursor-pointer rounded-md border border-neutral-200 bg-neutral-100 px-2 text-neutral-900"
        >
          {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
        <div className="flex items-center gap-1.5 text-neutral-500">
          跳转到：
          <input
            type="text" value={goToVal}
            onChange={e => setGoToVal(e.target.value.replace(/\D/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') handleGoTo(); }}
            placeholder={`${safePage}`}
            className="w-16 rounded-md border border-neutral-200 text-center text-neutral-900 outline-none focus:border-primary"
          />
          <button
            onClick={handleGoTo}
            disabled={!goToVal}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-neutral-200 bg-neutral-100 px-2 text-neutral-900 hover:bg-neutral-200 disabled:cursor-default disabled:text-neutral-300"
          >
            Go
          </button>
        </div>

        <div className="inline-flex gap-1.5">
          <button
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className={pageBtnClass(false)}
          >
            <StrokeIcon d={ICONS.chevronRight} style={{ transform: 'rotate(180deg)' }} />
          </button>
          {pageRange(safePage, total).map((p, i) =>
            p === -1
              ? <button key={`e-${i}`} disabled style={{ cursor: 'default' }} className={pageBtnClass(false)}>…</button>
              : <button key={p} onClick={() => onPageChange(p)} className={pageBtnClass(p === safePage)}>{p}</button>,
          )}
          <button
            disabled={safePage >= total}
            onClick={() => onPageChange(safePage + 1)}
            className={pageBtnClass(false)}
          >
            <StrokeIcon d={ICONS.chevronRight} />
          </button>
        </div>
      </div>
    </div>
  );
}

function pageBtnClass(cur: boolean): string {
  return cn(
    'inline-flex min-w-7 cursor-pointer items-center justify-center rounded-md border-0 p-0',
    'disabled:cursor-default disabled:bg-transparent disabled:text-neutral-300',
    cur
      ? 'bg-primary text-white hover:bg-primary-hover'
      : 'bg-transparent text-neutral-900 hover:bg-chip',
  );
}
