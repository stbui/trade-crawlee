'use client';

/**
 * Actor Reviews 页 — 真实数据对接
 */

import { useCustom, useCreate } from '@refinedev/core';
import { App, Modal, Input, Rate } from 'antd';
import { useState } from 'react';
import { useParams } from 'react-router';
import { EmptyState, StatCard , StatCardSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import PageLoader from '@/components/page-loader';

export default function ActorReviewsPage() {
  const { message: antMsg } = App.useApp();
  const { actorId } = useParams<{ actorId: string }>();
  const { query: q } = useCustom({
    url: `actors/${actorId}/reviews`,
    method: 'get',
  });
  const { mutateAsync: createReview } = useCreate();
  const [tab, setTab] = useState<'all' | '5' | '4' | '3' | '2' | '1'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newText, setNewText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loading = q?.isLoading ?? false;
  if (loading) return <StatCardSkeleton />;

  const data = (q?.data?.data ?? {}) as any;
  const items = data?.items || [];
  const stats = data?.stats || null;

  const total = stats?.total || 0;
  const avg = stats?.average || 0;
  const distribution = stats?.distribution || [];
  const recommendPct = stats?.recommendPct || 0;

  const filteredReviews = tab === 'all'
    ? items
    : items.filter((r: any) => r.rating === parseInt(tab));

  const handleCreateReview = async () => {
    if (!newText.trim()) { antMsg.warning('请输入评论内容'); return; }
    if (!actorId) return;
    setSubmitting(true);
    try {
      await createReview({ resource: `actors/${actorId}/reviews`, values: { rating: newRating, text: newText.trim() } });
      antMsg.success('评价已提交');
      setModalOpen(false);
      setNewRating(5);
      setNewText('');
    } catch { antMsg.error('提交失败'); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="max-w-[900px]">
      {/* 统计卡片 */}
      <div className="mb-10 grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-4">
        <StatCard label="平均评分" value={avg} className="text-center" />
        <StatCard label="总评价数" value={total.toLocaleString()} className="text-center" />
        <StatCard label="5 星好评" value={(distribution[0]?.count || 0).toLocaleString()} className="text-center" />
        <StatCard label="推荐率" value={`${recommendPct}%`} className="text-center" />
      </div>

      {/* 评分分布 */}
      <h3 className="mb-5 mt-0 text-2xl font-semibold text-neutral-900">评分分布</h3>
      <div className="mb-10 rounded-lg border border-neutral-200 bg-white p-6">
        {distribution.length === 0 ? (
          <EmptyState className="py-4">暂无评价数据</EmptyState>
        ) : (
          [5, 4, 3, 2, 1].map(stars => {
            const d = distribution.find((x: any) => x.stars === stars);
            const count = d?.count || 0;
            const pct = total > 0 ? (count / total) * 100 : 0;
            return (
              <div key={stars} className="mb-2.5 flex items-center gap-3 last:mb-0">
                <div className="flex w-8 items-center gap-0.5 text-lg text-neutral-900"><span className="font-semibold">{stars}</span> ★</div>
                <div className="h-2 flex-1 overflow-hidden rounded-sm bg-neutral-100"><div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${pct}%` }} /></div>
                <div className="w-[60px] text-right text-lg text-neutral-500">{count} ({pct.toFixed(1)}%)</div>
              </div>
            );
          })
        )}
      </div>

      {/* 过滤 + 写评价 */}
      <div className="flex gap-px mb-3 items-center justify-between">
        <div className="flex gap-2 flex-wrap">
          {(['all', '5', '4', '3', '2', '1'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} className={cn(
                'cursor-pointer rounded-md border border-neutral-200 px-3 py-1 text-xl',
                tab === t ? 'bg-primary text-white' : 'bg-white text-neutral-900 hover:opacity-85',
              )}>
              {t === 'all' ? '全部' : `${t} 星`}
            </button>
          ))}
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-transparent bg-primary px-3.5 text-xl font-medium text-white hover:bg-primary-hover">+ 写评价</button>
      </div>

      {/* 评论列表 */}
      {filteredReviews.length === 0 ? (
        <div className="mb-10 rounded-lg border border-neutral-200 bg-white p-6"><EmptyState className="py-8">暂无评价</EmptyState></div>
      ) : (
        filteredReviews.map((r: any) => (
          <div key={r.id} className="mb-5 rounded-lg border border-neutral-200 bg-white p-6">
            <div className="mb-3 flex items-start justify-between">
              <div>
                <div className="text-xl font-semibold text-neutral-900">{r.author}</div>
                <div className="mt-1">
                  <Rate disabled value={r.rating} className="text-sm" />
                </div>
              </div>
              <div className="text-lg text-neutral-500">{r.createdAt ? new Date(r.createdAt).toLocaleDateString('sv-SE') : '-'}</div>
            </div>
            <p className="mt-3 text-xl leading-normal text-[#333]">{r.text || '(无评论内容)'}</p>
            <div className="mt-3">
              <button className="cursor-pointer rounded-md border border-neutral-200 bg-transparent px-3 py-1 text-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">👍 有帮助 ({r.helpfulCount || 0})</button>
            </div>
          </div>
        ))
      )}

      {/* 写评价弹窗 */}
      <Modal
        title="写评价"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleCreateReview}
        confirmLoading={submitting}
        okText="提交"
        cancelText="取消"
      >
        <div className="grid gap-5 pt-3">
          <div>
            <label className="block mb-1 font-medium text-xl">评分</label>
            <Rate value={newRating} onChange={setNewRating} />
          </div>
          <div>
            <label className="block mb-1 font-medium text-xl">评价内容 *</label>
            <Input.TextArea
              value={newText}
              onChange={e => setNewText(e.target.value)}
              rows={4}
              placeholder="分享您的使用体验..."
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
