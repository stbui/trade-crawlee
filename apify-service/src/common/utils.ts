/**
 * Apify 模块工具函数
 *
 * 提供 ID 生成、时间戳、JSON 安全解析、对象排序等通用能力。
 */

import crypto from 'crypto';

/** 生成唯一 ID（UUID v4） */
export function uid(): string {
  return crypto.randomUUID();
}

/** 当前 ISO 时间戳 */
export function now(): string {
  return new Date().toISOString();
}

/** 安全解析 JSON，失败返回 fallback */
export function safeJson<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

/** 递归排序对象键，确保相同内容产生一致的 JSON 序列化结果 */
export function sortObjectKeys(obj: unknown, depth = 10): unknown {
  if (depth <= 0) return obj;
  if (Array.isArray(obj)) return obj.map((item) => sortObjectKeys(item, depth - 1));
  if (obj && typeof obj === 'object' && obj !== null) {
    return Object.keys(obj)
      .sort()
      .reduce(
        (acc, key) => {
          acc[key] = sortObjectKeys((obj as Record<string, unknown>)[key], depth - 1);
          return acc;
        },
        {} as Record<string, unknown>,
      );
  }
  return obj;
}
