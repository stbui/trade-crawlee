/**
 * Refine Data Provider — 封装 /api/* 接口
 *
 * 将现有 REST 接口适配为 Refine DataProvider 接口。
 * 后端响应格式：{ error_code: 0, data: { items?: T[], total?: number } | T, msg?: string }
 *
 * deleteMany / updateMany：后端无批量端点，逐个请求 + 容错（单条失败不阻断其余）
 */

import type {
  DataProvider,
  BaseRecord,
  GetListParams,
  GetListResponse,
  GetManyParams,
  GetManyResponse,
  GetOneParams,
  GetOneResponse,
  CreateParams,
  CreateResponse,
  CreateManyParams,
  CreateManyResponse,
  UpdateParams,
  UpdateResponse,
  UpdateManyParams,
  UpdateManyResponse,
  DeleteOneParams,
  DeleteOneResponse,
  DeleteManyParams,
  DeleteManyResponse,
  CustomParams,
  CustomResponse,
  Pagination,
} from '@refinedev/core';
import { getAppMessage } from './message-bridge';

/** API 基础路径 */
const BASE = '/api';

/** 统一解析后端响应，错误时 throw */
async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  const json = await res.json();
  if (json.error_code !== 0) {
    throw new Error(json.msg || '请求失败');
  }
  return json.data as T;
}

/** 构建带错误处理的 fetch */
async function apiFetch<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // 携带 cookie 中的 JWT Token
      ...options,
    });
    return await handleResponse<T>(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '请求失败';
    getAppMessage()?.error(msg);
    throw err;
  }
}

/** 将 Refine Pagination 转换为后端 page/pageSize */
function toPageParams(pagination?: Pagination): { page: number; pageSize: number } | null {
  if (!pagination || pagination.mode === 'off') return null;
  const page = pagination.currentPage || 1;
  const pageSize = pagination.pageSize || 20;
  return { page, pageSize };
}

export const dataProvider: DataProvider = {
  getApiUrl: () => BASE,

  /** 列表查询 GET /api/{resource} */
  async getList<TData extends BaseRecord = BaseRecord>(
    params: GetListParams,
  ): Promise<GetListResponse<TData>> {
    const { resource, pagination, filters } = params;
    const queryParams = new URLSearchParams();

    // 分页参数
    const page = toPageParams(pagination);
    if (page) {
      queryParams.set('page', String(page.page));
      queryParams.set('pageSize', String(page.pageSize));
    }

    // 筛选参数
    if (filters && filters.length > 0) {
      for (const filter of filters) {
        if ('field' in filter && 'value' in filter && filter.value !== undefined) {
          queryParams.set(filter.field, String(filter.value));
        }
      }
    }

    const qs = queryParams.toString();
    const url = qs ? `${BASE}/${resource}?${qs}` : `${BASE}/${resource}`;
    const data = await apiFetch<{ items?: TData[]; total?: number }>(url);

    return {
      data: data.items ?? ([] as TData[]),
      total: data.total ?? 0,
    };
  },

  /** 单条查询 GET /api/{resource}/{id} */
  async getOne<TData extends BaseRecord = BaseRecord>(
    params: GetOneParams,
  ): Promise<GetOneResponse<TData>> {
    const { resource, id } = params;
    const data = await apiFetch<TData>(`${BASE}/${resource}/${id}`);
    return { data };
  },

  /** 批量查询 GET /api/{resource}/by-ids?ids=1,2,3 */
  async getMany<TData extends BaseRecord = BaseRecord>(
    params: GetManyParams,
  ): Promise<GetManyResponse<TData>> {
    const { resource, ids } = params;
    const qs = new URLSearchParams({ ids: ids.join(',') });
    const data = await apiFetch<TData[]>(`${BASE}/${resource}/by-ids?${qs}`);
    return { data };
  },

  /** 创建 POST /api/{resource} */
  async create<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: CreateParams<TVariables>,
  ): Promise<CreateResponse<TData>> {
    const { resource, variables } = params;
    const data = await apiFetch<TData>(`${BASE}/${resource}`, {
      method: 'POST',
      body: JSON.stringify(variables),
    });
    return { data };
  },

  /** 更新 PUT /api/{resource}/{id} */
  async update<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: UpdateParams<TVariables>,
  ): Promise<UpdateResponse<TData>> {
    const { resource, id, variables } = params;
    const data = await apiFetch<TData>(`${BASE}/${resource}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(variables),
    });
    return { data };
  },

  /** 删除 DELETE /api/{resource}/{id} */
  async deleteOne<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: DeleteOneParams<TVariables>,
  ): Promise<DeleteOneResponse<TData>> {
    const { resource, id } = params;
    const data = await apiFetch<TData>(`${BASE}/${resource}/${id}`, {
      method: 'DELETE',
    });
    return { data };
  },

  /** 批量创建 POST /api/{resource} — 并行创建，容错 */
  async createMany<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: CreateManyParams<TVariables>,
  ): Promise<CreateManyResponse<TData>> {
    const { resource, variables } = params;
    const settled = await Promise.allSettled(
      variables.map((item) =>
        apiFetch<TData>(`${BASE}/${resource}`, {
          method: 'POST', body: JSON.stringify(item),
        }),
      ),
    );
    return { data: settled.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<TData>).value) };
  },

  /** 批量更新 PUT /api/{resource}/{id} — 并行更新，容错 */
  async updateMany<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: UpdateManyParams<TVariables>,
  ): Promise<UpdateManyResponse<TData>> {
    const { resource, ids, variables } = params;
    const settled = await Promise.allSettled(
      ids.map((id) =>
        apiFetch<TData>(`${BASE}/${resource}/${id}`, {
          method: 'PUT', body: JSON.stringify(variables),
        }),
      ),
    );
    return { data: settled.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<TData>).value) };
  },

  /** 批量删除 — 优先尝试批量端点 DELETE /api/{resource}，否则逐个删除容错 */
  async deleteMany<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: DeleteManyParams<TVariables>,
  ): Promise<DeleteManyResponse<TData>> {
    const { resource, ids } = params;
    const results: TData[] = [];

    // 尝试批量端点 POST /api/{resource}/batch-delete
    try {
      const batchRes = await fetch(`${BASE}/${resource}/batch-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ids }),
      });
      if (batchRes.ok) {
        const json = await batchRes.json();
        if (json.error_code === 0) {
          const batchData = json.data as { deleted?: number } | TData[];
          if (Array.isArray(batchData)) return { data: batchData };
          // { deleted: count } 格式，补齐 results
          const count = (batchData as { deleted?: number }).deleted ?? ids.length;
          return { data: ids.slice(0, count).map(() => ({} as TData)) };
        }
      }
    } catch { /* 无批量端点时降级为逐个删除 */ }

    // 降级：逐个删除，单条失败不阻断其余
    for (const id of ids) {
      try {
        const data = await apiFetch<TData>(`${BASE}/${resource}/${id}`, {
          method: 'DELETE',
        });
        results.push(data);
      } catch { /* 忽略单条失败 */ }
    }
    return { data: results };
  },

  /** 自定义请求 */
  async custom<TData extends BaseRecord = BaseRecord, TQuery = unknown, TPayload = unknown>(
    params: CustomParams<TQuery, TPayload>,
  ): Promise<CustomResponse<TData>> {
    const { url, method, payload } = params;
    const fullUrl = url.startsWith('http') ? url : `${BASE}/${url.replace(/^\//, '')}`;
    const data = await apiFetch<TData>(fullUrl, {
      method: method.toUpperCase(),
      body: payload ? JSON.stringify(payload) : undefined,
    });
    return { data };
  },
};
