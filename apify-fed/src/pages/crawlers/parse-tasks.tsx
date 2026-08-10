'use client';

/**
 * 解析任务管理页（详情页「解析」tab 内容）
 *
 * 解析任务完整 CRUD，各自独立规则/独立 Dataset：
 * - GET /v2/crawlers/{id}/parse-tasks — 列表
 * - POST /v2/crawlers/{id}/parse-tasks — 新增（服务端生成 id）
 * - PUT /v2/crawlers/{id}/parse-tasks/{taskId} — 更新
 * - DELETE /v2/crawlers/{id}/parse-tasks/{taskId} — 删除
 * - POST /v2/crawlers/{id}/parse-tasks/{taskId}/run — 单独解析（仅跑该任务，不采集）
 *
 * 增强数据（并行补充，失败不阻塞主列表）：
 * - 解析状态计数：GET /v2/crawlers/{id}/stats → snapshots.parseTasks[taskId]
 * - 产出 dataset：GET /v2/datasets 按 results-<crawlerId> 前缀过滤
 */

import { useParams } from 'react-router';
import { App, Card } from 'antd';
import { useCallback, useEffect, useState } from 'react';

import { api } from '@/utils/resource';
import { get, post, put } from '../../utils/fetch';
import type { Crawler, Dataset, ParseTask } from '@/types';
import ParseTasksEditor, { type ParseCounts } from './ParseTasksEditor';

export default function CrawlerParseTasksPage() {
  const { message } = App.useApp();
  const { crawlerId } = useParams<{ crawlerId: string }>();

  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<ParseTask[]>([]);
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [countsByTask, setCountsByTask] = useState<Record<string, ParseCounts>>({});
  const [datasetsByName, setDatasetsByName] = useState<Record<string, Dataset>>({});

  const load = async () => {
    if (!crawlerId) return;
    setLoading(true);
    try {
      const c = await get<Crawler>(api.crawler(crawlerId));
      const { items } = await get<{ items: ParseTask[] }>(api.crawlerParseTasks(crawlerId));
      // 存量 crawler 只有 parseRules 时合成 default 任务（首次保存即落库）
      const next = items.length
        ? items
        : (c.parseRules as unknown[])?.length
          ? [{ id: 'default', name: '默认解析', enabled: true, rules: c.parseRules as unknown[] }]
          : [];
      setTasks(next);
    } catch {
      // apiFetch 已提示
    } finally {
      setLoading(false);
    }
  };

  // 补充数据：状态计数 + 产出 dataset（与主列表并行，单路失败不影响另一路与主列表）
  const loadEnrich = useCallback(async () => {
    if (!crawlerId) return;
    const [statsRes, datasetsRes] = await Promise.allSettled([
      get<Record<string, any>>(api.crawlerStats(crawlerId)),
      get<{ items?: Dataset[] }>(api.datasets, { query: { limit: 500 } }),
    ]);
    if (statsRes.status === 'fulfilled') {
      setCountsByTask((statsRes.value?.snapshots?.parseTasks ?? {}) as Record<string, ParseCounts>);
    }
    if (datasetsRes.status === 'fulfilled') {
      const prefix = `results-${crawlerId}`;
      const byName = new Map(
        (datasetsRes.value.items || [])
          .filter((d) => d.name?.startsWith(prefix))
          .map((d) => [d.name, d] as const),
      );
      setDatasetsByName(Object.fromEntries(byName));
    }
  }, [crawlerId]);

  useEffect(() => {
    void load();
    void loadEnrich();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crawlerId]);

  // ─── 解析任务 CRUD ───

  const handleAddTask = async (draft: ParseTask): Promise<ParseTask> => {
    if (!crawlerId) throw new Error('no crawler');
    const data = await post<{ item: ParseTask }>(api.crawlerParseTasks(crawlerId), draft);
    message.success(`解析任务「${data.item.name}」已创建`);
    void loadEnrich();
    return data.item;
  };

  const handleSaveTask = async (task: ParseTask): Promise<ParseTask> => {
    if (!crawlerId) throw new Error('no crawler');
    setSavingTaskId(task.id);
    try {
      const data = await put<{ item: ParseTask }>(api.crawlerParseTask(crawlerId, task.id), task);
      return data.item;
    } finally {
      setSavingTaskId(null);
    }
  };

  const handleRunTask = async (taskId: string) => {
    if (!crawlerId) return;
    setRunningTaskId(taskId);
    try {
      const j = await post<{ id?: string }>(api.crawlerParseTaskRun(crawlerId, taskId));
      // 解析异步执行，延迟刷新状态计数（对齐快照页轮询节奏）
      setTimeout(() => {
        void loadEnrich();
      }, 2000);
      if (j?.id) {
        const name = tasks.find((t) => t.id === taskId)?.name || taskId;
        message.success(`已触发「${name}」增量解析 (run: ${String(j.id).slice(0, 8)})`);
      }
    } catch {
      // apiFetch 已提示
    } finally {
      setRunningTaskId(null);
    }
  };

  return (
    <div className="overflow-auto p-6">
      {loading ? (
        <Card loading className="!rounded-lg" />
      ) : (
        <ParseTasksEditor
          tasks={tasks}
          crawlerId={crawlerId ?? ''}
          countsByTask={countsByTask}
          datasetsByName={datasetsByName}
          onAddTask={handleAddTask}
          onSaveTask={handleSaveTask}
          onRunTask={handleRunTask}
          onTaskDeleted={() => void loadEnrich()}
          runningTaskId={runningTaskId}
          savingTaskId={savingTaskId}
        />
      )}
    </div>
  );
}
