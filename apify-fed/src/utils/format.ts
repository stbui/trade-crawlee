/**
 * 格式化工具 — 全站统一显示层格式化（纯函数，无副作用）
 *
 * 历史：字节/日期/耗时格式化曾在 8+/13+/5+ 处页面重复实现，
 * 统一收敛于此，页面侧禁止再手写 toFixed/Date 格式化链。
 */

/** 字节 → B/KB/MB/GB（空值/非法 → '—'） */
export function fmtBytes(n?: number | null): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

interface DateTimeOpts {
  /** 是否保留秒（HH:mm:ss），默认 HH:mm */
  seconds?: boolean
  /** 时区（如 Asia/Shanghai），默认本地时区 */
  timeZone?: string
}

/** ISO 时间 → YYYY-MM-DD HH:mm[:ss]（空值/非法输入 → '—'） */
export function fmtDateTime(t?: string | null, opts?: DateTimeOpts): string {
  if (!t) return '—';
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '—';
  const s = d
    .toLocaleString('sv-SE', { hour12: false, timeZone: opts?.timeZone })
    .replace('T', ' ');
  return opts?.seconds ? s.slice(0, 19) : s.slice(0, 16);
}

/** 耗时 ms → 人类可读：<60s 显示秒，否则 Xm Ys（空值/≤0 → '—'） */
export function fmtDuration(ms?: number | null): string {
  if (ms == null || Number.isNaN(ms) || ms <= 0) return '—';
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s}s`;
}

/** 千分位数字（空值/非法 → '—'） */
export function fmtNum(n?: number | null): string {
  if (n == null || Number.isNaN(n)) return '—';
  return n.toLocaleString('en-US');
}
