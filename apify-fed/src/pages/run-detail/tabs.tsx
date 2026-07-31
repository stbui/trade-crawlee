'use client';

import { Typography, Empty, Flex } from 'antd';

import type { Run } from '@/types';

import { useColors } from './icons';

const { Title, Text } = Typography;

interface LiveViewTabProps {
  run: Run | null
}

export function LiveViewTab({ run }: LiveViewTabProps) {
  const C = useColors();
  if (run?.status === 'running' && run.containerUrl) {
    return (
      <div>
        <Flex align="center" gap="small" className="mb-5">
          <Title level={5} className="m-0">Live view</Title>
          <Text type="success" className="text-xs">● LIVE</Text>
        </Flex>
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', background: C.bgMuted }}>
          <iframe
            src={run.containerUrl}
            title="Actor live view"
            className="w-full h-[70vh] border-0 bg-surface"
            sandbox="allow-scripts allow-same-origin allow-forms"
          />
        </div>
        <Text type="secondary" className="block mt-4 text-xs">
          Container: <code className="inline-code">{run.containerUrl}</code>
        </Text>
      </div>
    );
  }
  return <Empty description="实时预览仅对运行中的任务可用" />;
}

interface IntegrationsTabProps {
  run: Run | null
}

export function IntegrationsTab({ run }: IntegrationsTabProps) {
  const C = useColors();
  if (!run) return <Empty description="暂无数据" />;
  const integrations = run.chargedEventCounts ? Object.entries(run.chargedEventCounts) : [];
  return (
    <div>
      <Title level={5} className="mb-5">Triggered Integrations ({integrations.length})</Title>
      {integrations.length === 0 ? (
        <Empty description="本次运行未触发任何集成。" />
      ) : (
        <div>
          {integrations.map(([name, count]) => {
            const event = run.pricingInfo?.pricingPerEvent?.actorChargeEvents?.[name];
            return (
              <Flex key={name} align="center" gap="20px" style={{ padding: '20px', borderBottom: `1px solid ${C.bgMuted}` }}>
                <div className="flex-1">
                  <Text strong>{event?.eventTitle || name}</Text>
                  {event?.eventDescription && (
                    <Text type="secondary" className="block text-xs mt-0.5">
                      {event.eventDescription}
                    </Text>
                  )}
                </div>
                <div className="text-right">
                  <Text strong className="text-sm">{count} ×</Text>
                  {event?.eventPriceUsd !== undefined && (
                    <Text type="secondary" className="block text-xs">
                      ${(event.eventPriceUsd * count).toFixed(3)}
                    </Text>
                  )}
                </div>
              </Flex>
            );
          })}
        </div>
      )}
    </div>
  );
}
