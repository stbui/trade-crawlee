'use client';

/**
 * TaskRunsPage — 任务详情·运行记录子页（薄壳）
 * 复用全局 RunsTable，按 taskId 过滤该任务触发的运行记录。
 */

import { useParams } from 'react-router';

import { RunsTable } from '../runs/list';

export default function TaskRunsPage() {
  const { taskId } = useParams<{ taskId: string }>();

  return <RunsTable taskId={taskId} />;
}
