/**
 * ActorRunsPage — Actor 详情·运行记录子页（薄壳）
 * 表格/数据/筛选/操作复用全局 RunsTable（传入 actorId 自动过滤该执行器的运行记录）。
 */

import { useParams } from 'react-router';

import { ContentContainer } from '@/components';

import { RunsTable } from '../runs/list';

export default function ActorRunsPage() {
  const { actorId } = useParams<{ actorId: string }>();

  return (
    <ContentContainer>
      <RunsTable actorId={actorId} />
    </ContentContainer>
  );
}
