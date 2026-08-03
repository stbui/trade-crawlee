/**
 * 官方 API v2 运行状态（大写枚举）→ 前端内部小写
 *
 * 后端 v2 层按官方 Apify API 约定返回大写状态
 * （READY / RUNNING / SUCCEEDED / FAILED / ABORTED / TIMED-OUT），
 * 前端各页面按小写比较（pending / running / succeeded / failed / aborted / timeout）。
 * 在 data-provider 响应边界统一归一化，页面代码保持小写比较不变。
 */

/** 官方 API 大写 → 内部小写 */
const RUN_STATUS_MAP: Record<string, string> = {
  READY: 'pending',
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  ABORTED: 'aborted',
  'TIMED-OUT': 'timeout',
  TIMED_OUT: 'timeout',
};

/** 响应可能包含运行 status 字段的资源（运行类/执行器类） */
const STATUS_RESOURCE_RE = /(^|\/)runs$|(^|\/)(actors|acts)(\/|$)/;

/**
 * 深遍历响应数据，将命中官方枚举的状态字段改写为小写（就地修改）
 *
 * 只处理「记录自身」的状态字段：数组元素 / 分页 { items } 包装 / 单条记录，
 * 不递归嵌套对象 —— run.input / task.input / 数据集条目等业务数据不受影响。
 * - `status`: 仅 runs / actors 资源映射（避免数据集条目等业务数据被误改）
 * - `lastRunStatus`: 任意资源（字段名 + 值双重匹配，只可能出现在执行器类对象上）
 */
export function normalizeRunStatuses<T>(data: T, resource: string): T {
  const hasStatusField = STATUS_RESOURCE_RE.test(resource);

  /** 归一化单条记录自身的状态字段 */
  const mapRecord = (record: unknown) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return;
    const obj = record as Record<string, unknown>;
    if (typeof obj.lastRunStatus === 'string' && RUN_STATUS_MAP[obj.lastRunStatus]) {
      obj.lastRunStatus = RUN_STATUS_MAP[obj.lastRunStatus];
    }
    if (hasStatusField && typeof obj.status === 'string' && RUN_STATUS_MAP[obj.status]) {
      obj.status = RUN_STATUS_MAP[obj.status];
    }
  };

  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const item of node) mapRecord(item);
      return node;
    }
    if (node && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      // 分页包装 { items: [...] } → 深入 items；单条记录 → 直接归一化
      if (Array.isArray(obj.items)) {
        for (const item of obj.items) mapRecord(item);
      } else {
        mapRecord(node);
      }
    }
    return node;
  };

  return walk(data) as T;
}
