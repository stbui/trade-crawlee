/**
 * 轻量 cron 表达式匹配器
 *
 * 支持标准 5 段 cron: 分 时 日 月 周
 * - 星号        通配
 * - 星号/5      步进
 * - 1,2,3       列表
 * - 1-5         范围
 * - 数字        精确值
 *
 * 不依赖第三方库，仅用于分钟级调度判断。
 */

export type CronField = number[];

/** 解析单个 cron 字段表达式为允许值集合 */
export function parseCronField(expr: string, min: number, max: number): CronField {
  const values = new Set<number>();
  for (const part of expr.split(',')) {
    const p = part.trim();
    if (!p) continue;

    const stepMatch = p.match(/^(\*|\d+-\d+|\d+)\/(\d+)$/);
    if (stepMatch) {
      const [, range, stepStr] = stepMatch;
      const step = parseInt(stepStr, 10);
      if (step <= 0) continue;
      let start = min;
      let end = max;
      if (range !== '*') {
        const [a, b] = range.split('-').map(Number);
        start = a;
        end = b !== undefined ? b : a;
      }
      for (let v = start; v <= end; v += step) values.add(v);
      continue;
    }

    // 裸 * 通配：全范围
    if (p === '*') {
      for (let v = min; v <= max; v++) values.add(v);
      continue;
    }

    const rangeMatch = p.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const [a, b] = [parseInt(rangeMatch[1], 10), parseInt(rangeMatch[2], 10)];
      for (let v = Math.min(a, b); v <= Math.max(a, b); v++) values.add(v);
      continue;
    }

    const num = parseInt(p, 10);
    if (!Number.isNaN(num)) values.add(num);
  }
  return Array.from(values).filter((v) => v >= min && v <= max).sort((a, b) => a - b);
}

export interface CronExpr {
  minute: CronField;
  hour: CronField;
  dayOfMonth: CronField;
  month: CronField;
  dayOfWeek: CronField;
}

/** 解析完整 cron 表达式（5 段） */
export function parseCron(expr: string): CronExpr | null {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  return {
    minute: parseCronField(parts[0], 0, 59),
    hour: parseCronField(parts[1], 0, 23),
    dayOfMonth: parseCronField(parts[2], 1, 31),
    month: parseCronField(parts[3], 1, 12),
    dayOfWeek: parseCronField(parts[4], 0, 6),
  };
}

/** 判断给定时间是否匹配 cron 表达式 */
export function cronMatches(expr: CronExpr, date: Date): boolean {
  const minute = date.getMinutes();
  const hour = date.getHours();
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const dow = date.getDay();

  // 日/周匹配语义（标准 cron）：一方为通配（全范围）时只按另一方约束；
  // 双方都有限制时，任一命中即可
  const domFull = expr.dayOfMonth.length === 31;
  const dowFull = expr.dayOfWeek.length === 7;
  let dayOk: boolean;
  if (domFull && dowFull) dayOk = true;
  else if (domFull) dayOk = expr.dayOfWeek.includes(dow);
  else if (dowFull) dayOk = expr.dayOfMonth.includes(day);
  else dayOk = expr.dayOfMonth.includes(day) || expr.dayOfWeek.includes(dow);

  return (
    expr.minute.includes(minute) &&
    expr.hour.includes(hour) &&
    dayOk &&
    expr.month.includes(month)
  );
}

/** 计算下一次匹配时间（最多向前找 1 年） */
export function nextCronRun(expr: CronExpr, from: Date = new Date()): Date | null {
  const candidate = new Date(from.getTime());
  candidate.setSeconds(0, 0);
  // 从下一分钟开始找
  candidate.setMinutes(candidate.getMinutes() + 1);
  for (let i = 0; i < 365 * 24 * 60; i++) {
    if (cronMatches(expr, candidate)) return candidate;
    candidate.setMinutes(candidate.getMinutes() + 1);
  }
  return null;
}

/** 便捷函数：字符串表达式直接判断 */
export function cronStringMatches(expr: string, date: Date = new Date()): boolean {
  const parsed = parseCron(expr);
  return parsed ? cronMatches(parsed, date) : false;
}
