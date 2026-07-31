/**
 * 通用分页组件 — Footer + Items per page + Go-to-page + 页码区间
 */
import { useState } from 'react';

import { Button } from 'antd';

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
          className="cursor-pointer rounded-md border border-line bg-neutral-100 px-2 text-neutral-900"
        >
          {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
        <div className="flex items-center gap-1.5 text-muted">
          跳转到：
          <input
            type="text" value={goToVal}
            onChange={e => setGoToVal(e.target.value.replace(/\D/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') handleGoTo(); }}
            placeholder={`${safePage}`}
            className="w-16 rounded-md border border-line text-center text-neutral-900 outline-none focus:border-primary"
          />
          <Button size="small" onClick={handleGoTo} disabled={!goToVal}>Go</Button>
        </div>

        <div className="inline-flex gap-1.5">
          <Button
            size="small"
            type="text"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            icon={<StrokeIcon d={ICONS.chevronRight} style={{ transform: 'rotate(180deg)' }} />}
          />
          {pageRange(safePage, total).map((p, i) =>
            p === -1
              ? <span key={`e-${i}`} className="min-w-7 text-center text-muted">…</span>
              : (
                <Button
                  key={p}
                  size="small"
                  type={p === safePage ? 'primary' : 'text'}
                  onClick={() => onPageChange(p)}
                  className={cn(p !== safePage && 'text-neutral-900 hover:bg-chip')}
                >
                  {p}
                </Button>
              ),
          )}
          <Button
            size="small"
            type="text"
            disabled={safePage >= total}
            onClick={() => onPageChange(safePage + 1)}
            icon={<StrokeIcon d={ICONS.chevronRight} />}
          />
        </div>
      </div>
    </div>
  );
}
