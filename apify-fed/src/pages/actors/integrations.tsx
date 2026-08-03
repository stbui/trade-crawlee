'use client';

/**
 * ActorIntegrationsPage — Actor 详情·集成子页（薄壳）
 * 复用全局 IntegrationsTable（该执行器的 Webhook）与 SchedulesTable（动作含该执行器的定时任务）。
 */

import { useParams } from 'react-router';

import { ContentContainer } from '@/components';

import { IntegrationsTable } from '../integrations/list';
import { SchedulesTable } from '../schedules/list';

export default function ActorIntegrationsPage() {
  const { actorId } = useParams<{ actorId: string }>();

  return (
    <ContentContainer>
      <div className="flex flex-col gap-6">
        <div className="font-bold">集成</div>
        <IntegrationsTable actorId={actorId} />
        <div className="font-bold">定时任务</div>
        <SchedulesTable actorId={actorId} />
      </div>
    </ContentContainer>
  );
}
