'use client';

/**
 * ActorSavedTasksPage — Actor 详情·已保存任务子页（薄壳）
 * 表格/数据/筛选/操作复用全局 TasksTable（传入 actorId 自动过滤该执行器的任务）。
 */

import { useParams } from 'react-router';

import { ContentContainer } from '@/components';

import { TasksTable } from '../tasks/list';

export default function ActorSavedTasksPage() {
  const { actorId } = useParams<{ actorId: string }>();

  return (
    <ContentContainer>
      <TasksTable actorId={actorId} />
    </ContentContainer>
  );
}
