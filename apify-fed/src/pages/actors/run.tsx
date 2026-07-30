'use client';

/**
 * Actor 运行页 — 内嵌运行记录视图
 *
 * 在 /apify/actors/:actorId/run 路径下渲染内嵌运行记录，
 * 复用 RunInline 组件展示最新一次运行详情。
 */

import { useParams } from 'react-router';

import RunInline from './run-inline';

export default function ActorRunPage() {
  const { actorId } = useParams<{ actorId: string }>();
  if (!actorId) return null;
  return <RunInline actorId={actorId} />;
}
