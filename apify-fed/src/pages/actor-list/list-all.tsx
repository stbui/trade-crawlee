import { useList } from '@refinedev/core';
import { Card, Avatar, Empty, Flex } from 'antd';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';

import { StrokeIcon, ICONS } from '@/components';
import type { Actor } from '@/types';

/** Actor 类别 → 图标底色 */
function categoryColor(category: string): string {
  const map: Record<string, string> = {
    scraper: '#246dff', crawler: '#22b455',
    api: '#d48806', automation: '#722ed1', custom: '#999',
  };
  return map[category] || map.custom;
}

/** Actor 类别 → 中文标签 */
function categoryLabel(category: string): string {
  const map: Record<string, string> = {
    scraper: '采集', crawler: '爬虫', api: 'API', automation: '自动化', custom: '自定义',
  };
  return map[category] || category || '未分类';
}

export function DashboardActorCards() {
  const navigate = useNavigate();
  const { result: actorsResult } = useList({ resource: 'actors', pagination: { mode: 'off' } });

  const suggestedActors = useMemo(() => {
    const actors = (actorsResult?.data ?? []) as Actor[];
    return actors.slice(0, 4);
  }, [actorsResult]);

  return suggestedActors.length === 0 ? (
    <Empty description="暂无执行器" className="py-8" />
  ) : (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
      {suggestedActors.map(a => (
        <Card
          key={a.id}
          size="small"
          hoverable
          className="h-full cursor-pointer"
          styles={{ body: { height: '100%', display: 'flex', flexDirection: 'column' } }}
          onClick={() => navigate(`/apify/actors/${a.id}`)}
        >
          <Card.Meta
            avatar={
              a.icon ? (
                <Avatar shape="square" size={44} src={a.icon} />
              ) : (
                <Avatar shape="square" size={44} style={{ backgroundColor: categoryColor(a.category), fontSize: 18, fontWeight: 600 }}>
                  {a.name?.charAt(0)?.toUpperCase()}
                </Avatar>
              )
            }
            title={a.name}
            description={<span className="text-xs text-muted">{categoryLabel(a.category)}</span>}
          />
          <p className="py-2">{a.description || '暂无描述'}</p>
          <Flex align="center" gap={6} className="mt-auto border-t border-line pt-3 text-sm text-muted">
            <StrokeIcon d={ICONS.runs} size={14} />
            {a.totalRuns || 0} 次运行
          </Flex>
        </Card>
      ))}
    </div>
  );
}
