'use client';

import { Typography, Empty, Flex } from 'antd';

import type { Run } from '@/types';

import { C } from './icons';
import { CodeEl } from './styles';

const { Title, Text } = Typography;

interface LiveViewTabProps {
  run: Run | null
}

export function LiveViewTab({ run }: LiveViewTabProps) {
  if (run?.status === 'running' && run.containerUrl) {
    return (
      <div>
        <Flex align="center" gap="small" style={{ marginBottom: '1.2rem' }}>
          <Title level={5} style={{ margin: 0 }}>Live view</Title>
          <Text type="success" style={{ fontSize: '1.2rem' }}>● LIVE</Text>
        </Flex>
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', background: C.bgMuted }}>
          <iframe
            src={run.containerUrl}
            title="Actor live view"
            style={{ width: '100%', height: '70vh', border: 0, background: '#fff' }}
            sandbox="allow-scripts allow-same-origin allow-forms"
          />
        </div>
        <Text type="secondary" style={{ display: 'block', marginTop: '1rem', fontSize: '1.2rem' }}>
          Container: <CodeEl>{run.containerUrl}</CodeEl>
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
  if (!run) return <Empty description="暂无数据" />;
  const integrations = run.chargedEventCounts ? Object.entries(run.chargedEventCounts) : [];
  return (
    <div>
      <Title level={5} style={{ marginBottom: '1.2rem' }}>Triggered Integrations ({integrations.length})</Title>
      {integrations.length === 0 ? (
        <Empty description="本次运行未触发任何集成。" />
      ) : (
        <div>
          {integrations.map(([name, count]) => {
            const event = run.pricingInfo?.pricingPerEvent?.actorChargeEvents?.[name];
            return (
              <Flex key={name} align="center" gap="1.2rem" style={{ padding: '1.2rem', borderBottom: `1px solid ${C.bgMuted}` }}>
                <div style={{ flex: 1 }}>
                  <Text strong>{event?.eventTitle || name}</Text>
                  {event?.eventDescription && (
                    <Text type="secondary" style={{ display: 'block', fontSize: '1.2rem', marginTop: 2 }}>
                      {event.eventDescription}
                    </Text>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <Text strong style={{ fontSize: '1.3rem' }}>{count} ×</Text>
                  {event?.eventPriceUsd !== undefined && (
                    <Text type="secondary" style={{ display: 'block', fontSize: '1.2rem' }}>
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
