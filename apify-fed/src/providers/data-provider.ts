/**
 * Refine Data Provider — 封装 Apify API v2 接口
 *
 * 后端响应格式：成功 { data: T }；分页 { data: { items?, total?, ... } }
 * v2 无 by-ids/batch-delete 批量端点：getMany 逐个查询、deleteMany 逐个删除（容错）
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

import { BASE, apiFetch } from '../lib/api-client';
import { normalizeRunStatuses } from '../lib/run-status';

/** 将 Refine Pagination 转换为 v2 offset/limit */
function toOffsetLimit(pagination?: Pagination): { offset: number; limit: number } | null {
  if (!pagination || pagination.mode === 'off') return null;
  const page = pagination.currentPage || 1;
  const pageSize = pagination.pageSize || 20;
  return { offset: (page - 1) * pageSize, limit: pageSize };
}

/** 旧资源名 → Apify v2 资源路径映射（Refine resource 名与 v2 端点名不同） */
function mapResource(resource: string): string {
  const map: Record<string, string> = {
    actors: 'acts',
    runs: 'actor-runs',
    tasks: 'actor-tasks',
    'kv-stores': 'key-value-stores',
    'request-queues': 'request-queues',
    'notification-preferences': 'notification-preferences',
    'settings/workspace': 'settings/workspace',
    tokens: 'api-tokens',
  };
  // 嵌套资源：actors/{id}/runs → acts/{id}/runs
  for (const [from, to] of Object.entries(map)) {
    if (resource === from || resource.startsWith(`${from}/`)) {
      return to + resource.slice(from.length);
    }
  }
  return resource;
}

export const dataProvider: DataProvider = {
  getApiUrl: () => BASE,

  /** 列表查询 GET /v2/{resource}?offset&limit */
  async getList<TData extends BaseRecord = BaseRecord>(
    params: GetListParams,
  ): Promise<GetListResponse<TData>> {
    const { resource, pagination, filters } = params;
    const mappedResource = mapResource(resource);
    const queryParams = new URLSearchParams();

    // 分页参数（v2 offset/limit）
    const offsetLimit = toOffsetLimit(pagination);
    if (offsetLimit) {
      queryParams.set('offset', String(offsetLimit.offset));
      queryParams.set('limit', String(offsetLimit.limit));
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
    const url = qs ? `${BASE}/${mappedResource}?${qs}` : `${BASE}/${mappedResource}`;
    const data = (await apiFetch<unknown>(url)) as any;
    // 官方 v2 运行状态为大写枚举，统一归一化为前端小写（页面按小写比较）
    normalizeRunStatuses(data, resource);

    // v2 dataset items 返回裸数组；分页资源返回 { items, total }
    const items: TData[] = Array.isArray(data) ? data : (data?.items ?? []);
    const total = Array.isArray(data) ? data.length : (data?.total ?? 0);

    return {
      data: items,
      total,
    };
  },

  /** 单条查询 GET /v2/{resource}/{id} */
  async getOne<TData extends BaseRecord = BaseRecord>(
    params: GetOneParams,
  ): Promise<GetOneResponse<TData>> {
    const { resource, id } = params;
    const mappedResource = mapResource(resource);
    const data = await apiFetch<TData>(`${BASE}/${mappedResource}/${id}`);
    normalizeRunStatuses(data, resource);
    return { data };
  },

  /** 批量查询（v2 无 by-ids 端点，逐个 getOne 并行） */
  async getMany<TData extends BaseRecord = BaseRecord>(
    params: GetManyParams,
  ): Promise<GetManyResponse<TData>> {
    const { resource, ids } = params;
    const mappedResource = mapResource(resource);
    const settled = await Promise.allSettled(
      ids.map((id) => apiFetch<TData>(`${BASE}/${mappedResource}/${id}`)),
    );
    const values = settled.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<TData>).value);
    values.forEach((v) => normalizeRunStatuses(v, resource));
    return { data: values };
  },

  /** 创建 POST /v2/{resource} */
  async create<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: CreateParams<TVariables>,
  ): Promise<CreateResponse<TData>> {
    const { resource, variables } = params;
    const mappedResource = mapResource(resource);
    const data = await apiFetch<TData>(`${BASE}/${mappedResource}`, {
      method: 'POST',
      body: JSON.stringify(variables),
    });
    return { data };
  },

  /** 更新 PUT /v2/{resource}/{id} */
  async update<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: UpdateParams<TVariables>,
  ): Promise<UpdateResponse<TData>> {
    const { resource, id, variables } = params;
    const mappedResource = mapResource(resource);
    const data = await apiFetch<TData>(`${BASE}/${mappedResource}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(variables),
    });
    return { data };
  },

  /** 删除 DELETE /v2/{resource}/{id} */
  async deleteOne<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: DeleteOneParams<TVariables>,
  ): Promise<DeleteOneResponse<TData>> {
    const { resource, id } = params;
    const mappedResource = mapResource(resource);
    const data = await apiFetch<TData>(`${BASE}/${mappedResource}/${id}`, {
      method: 'DELETE',
    });
    return { data };
  },

  /** 批量创建 POST /v2/{resource} — 并行创建，容错 */
  async createMany<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: CreateManyParams<TVariables>,
  ): Promise<CreateManyResponse<TData>> {
    const { resource, variables } = params;
    const mappedResource = mapResource(resource);
    const settled = await Promise.allSettled(
      variables.map((item) =>
        apiFetch<TData>(`${BASE}/${mappedResource}`, {
          method: 'POST', body: JSON.stringify(item),
        }),
      ),
    );
    return { data: settled.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<TData>).value) };
  },

  /** 批量更新 PUT /v2/{resource}/{id} — 并行更新，容错 */
  async updateMany<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: UpdateManyParams<TVariables>,
  ): Promise<UpdateManyResponse<TData>> {
    const { resource, ids, variables } = params;
    const mappedResource = mapResource(resource);
    const settled = await Promise.allSettled(
      ids.map((id) =>
        apiFetch<TData>(`${BASE}/${mappedResource}/${id}`, {
          method: 'PUT', body: JSON.stringify(variables),
        }),
      ),
    );
    return { data: settled.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<TData>).value) };
  },

  /** 批量删除 — 逐个 DELETE 容错（v2 无 batch-delete 端点） */
  async deleteMany<TData extends BaseRecord = BaseRecord, TVariables = object>(
    params: DeleteManyParams<TVariables>,
  ): Promise<DeleteManyResponse<TData>> {
    const { resource, ids } = params;
    const mappedResource = mapResource(resource);
    const results: TData[] = [];
    for (const id of ids) {
      try {
        const data = await apiFetch<TData>(`${BASE}/${mappedResource}/${id}`, {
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
