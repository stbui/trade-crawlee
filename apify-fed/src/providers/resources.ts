/**
 * Refine 资源定义
 *
 * 所有 apify 模块的资源在此注册，用于 Refine 的资源匹配、
 * 路由感知、权限控制和菜单生成。
 *
 * 路径对应现有路由结构（router.tsx），确保 resource 反射正确。
 */

import type { ResourceProps } from '@refinedev/core';

export const resources: ResourceProps[] = [
  {
    name: 'crawlers',
    meta: {
      label: '爬虫',
      route: '/apify/crawlers',
    },
  },
  {
    name: 'actors',
    meta: {
      label: '执行器',
      route: '/apify/actors',
    },
  },
  {
    name: 'runs',
    meta: {
      label: '运行记录',
      route: '/apify/actors/runs',
    },
  },
  {
    name: 'tasks',
    meta: {
      label: '保存的任务',
      route: '/apify/actors/tasks',
    },
  },
  {
    name: 'schedules',
    meta: {
      label: '定时任务',
      route: '/apify/schedules',
    },
  },
  {
    name: 'builds',
    meta: {
      label: '构建',
    },
  },
  {
    name: 'datasets',
    meta: {
      label: '数据集',
      route: '/apify/storage/datasets',
    },
  },
  {
    name: 'kv-stores',
    meta: {
      label: 'KV 存储',
      route: '/apify/storage/kv-stores',
    },
  },
  {
    name: 'request-queues',
    meta: {
      label: '请求队列',
      route: '/apify/storage/queues',
    },
  },
  {
    name: 'bookmarks',
    meta: {
      label: '收藏',
    },
  },
  {
    name: 'issues',
    meta: {
      label: '问题',
    },
  },
  {
    name: 'reviews',
    meta: {
      label: '评审',
    },
  },
  {
    name: 'webhooks',
    meta: {
      label: 'Webhook',
    },
  },
  {
    name: 'proxies',
    meta: {
      label: '代理',
      route: '/apify/proxy',
    },
  },
];
