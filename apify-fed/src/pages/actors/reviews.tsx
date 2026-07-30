'use client';

/**
 * Actor Reviews 页 — 真实数据对接
 */

import { useCustom, useCreate } from '@refinedev/core';
import { Modal, Input, Rate, message as antMsg } from 'antd';
import { useState } from 'react';
import { useParams } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';

const theme = THEME;

const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1rem; margin-bottom: 2.4rem;`;
const StatCard = styled.div`background: ${theme.bg}; border: 1px solid ${theme.border}; border-radius: 8px; padding: 1.6rem; text-align: center;`;
const StatValue = styled.div`font-size: 2.4rem; font-weight: 650; color: ${theme.primary}; margin-bottom: 0.4rem; line-height: 1.2;`;
const StatLabel = styled.div`font-size: 1.2rem; color: ${theme.textMuted};`;

const SectionTitle = styled.h3`font-size: 1.6rem; font-weight: 600; color: ${theme.text}; margin: 0 0 1.2rem;`;
const DistCard = styled.div`background: ${theme.bg}; border: 1px solid ${theme.border}; border-radius: 8px; padding: 1.6rem; margin-bottom: 2.4rem;`;
const DistRow = styled.div`display: flex; align-items: center; gap: 0.8rem; margin-bottom: 0.6rem; &:last-child { margin-bottom: 0; }`;
const DistLabel = styled.div`width: 32px; font-size: 1.2rem; color: ${theme.text}; display: flex; align-items: center; gap: 0.2rem;`;
const DistBarWrap = styled.div`flex: 1; height: 8px; background: ${theme.bgMuted}; border-radius: 4px; overflow: hidden;`;
const DistBar = styled.div<{ $pct: number }>`height: 100%; background: ${theme.primary}; width: ${p => p.$pct}%; transition: width 0.2s;`;
const DistCount = styled.div`width: 60px; text-align: right; font-size: 1.2rem; color: ${theme.textMuted};`;

const ReviewCard = styled.div`background: ${theme.bg}; border: 1px solid ${theme.border}; border-radius: 8px; padding: 1.6rem; margin-bottom: 1.2rem;`;
const ReviewHeader = styled.div`display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.8rem;`;
const ReviewAuthor = styled.div`font-weight: 600; color: ${theme.text}; font-size: 1.4rem;`;
const ReviewDate = styled.div`font-size: 1.2rem; color: ${theme.textMuted};`;
const ReviewText = styled.p`font-size: 1.4rem; color: #333; margin: 0.8rem 0 0; line-height: 1.6;`;
const HelpfulBtn = styled.button`background: none; border: 1px solid ${theme.border}; border-radius: 6px; padding: 0.3rem 0.8rem; font-size: 1.2rem; color: ${theme.textMuted}; cursor: pointer; &:hover { background: ${theme.bgMuted}; color: ${theme.text}; }`;
const FilterBtn = styled.button<{ $active: boolean }>`
  padding: 4px 12px; font-size: 1.3rem; border-radius: 6px;
  border: 1px solid ${theme.border};
  background: ${p => p.$active ? theme.primary : theme.bg};
  color: ${p => p.$active ? '#fff' : theme.text};
  cursor: pointer;
  &:hover { opacity: 0.85; }
`;
const BtnP = styled.button`
  display: inline-flex; align-items: center; gap: 0.4rem;
  border: 1px solid transparent; color: #fff; background: ${theme.primary};
  font-size: 1.3rem; font-weight: 500; height: 32px; padding: 0 14px;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #1a5ae0; }
`;

export default function ActorReviewsPage() {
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
  if (loading) return <PageLoader />;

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
    <div style={{ maxWidth: 900 }}>
      {/* 统计卡片 */}
      <Grid>
        <StatCard>
          <StatValue>{avg}</StatValue>
          <StatLabel>平均评分</StatLabel>
        </StatCard>
        <StatCard>
          <StatValue>{total.toLocaleString()}</StatValue>
          <StatLabel>总评价数</StatLabel>
        </StatCard>
        <StatCard>
          <StatValue>{(distribution[0]?.count || 0).toLocaleString()}</StatValue>
          <StatLabel>5 星好评</StatLabel>
        </StatCard>
        <StatCard>
          <StatValue>{recommendPct}%</StatValue>
          <StatLabel>推荐率</StatLabel>
        </StatCard>
      </Grid>

      {/* 评分分布 */}
      <SectionTitle>评分分布</SectionTitle>
      <DistCard>
        {distribution.length === 0 ? (
          <div style={{ textAlign: 'center', color: theme.textMuted, padding: '1rem' }}>暂无评价数据</div>
        ) : (
          [5, 4, 3, 2, 1].map(stars => {
            const d = distribution.find((x: any) => x.stars === stars);
            const count = d?.count || 0;
            const pct = total > 0 ? (count / total) * 100 : 0;
            return (
              <DistRow key={stars}>
                <DistLabel><span style={{ fontWeight: 600 }}>{stars}</span> ★</DistLabel>
                <DistBarWrap><DistBar $pct={pct} /></DistBarWrap>
                <DistCount>{count} ({pct.toFixed(1)}%)</DistCount>
              </DistRow>
            );
          })
        )}
      </DistCard>

      {/* 过滤 + 写评价 */}
      <div style={{ display: 'flex', gap: 0.4, marginBottom: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['all', '5', '4', '3', '2', '1'] as const).map(t => (
            <FilterBtn key={t} $active={tab === t} onClick={() => setTab(t)}>
              {t === 'all' ? '全部' : `${t} 星`}
            </FilterBtn>
          ))}
        </div>
        <BtnP onClick={() => setModalOpen(true)}>+ 写评价</BtnP>
      </div>

      {/* 评论列表 */}
      {filteredReviews.length === 0 ? (
        <DistCard><div style={{ textAlign: 'center', color: theme.textMuted, padding: '2rem' }}>暂无评价</div></DistCard>
      ) : (
        filteredReviews.map((r: any) => (
          <ReviewCard key={r.id}>
            <ReviewHeader>
              <div>
                <ReviewAuthor>{r.author}</ReviewAuthor>
                <div style={{ marginTop: 4 }}>
                  <Rate disabled value={r.rating} style={{ fontSize: 14 }} />
                </div>
              </div>
              <ReviewDate>{r.createdAt ? new Date(r.createdAt).toLocaleDateString('sv-SE') : '-'}</ReviewDate>
            </ReviewHeader>
            <ReviewText>{r.text || '(无评论内容)'}</ReviewText>
            <div style={{ marginTop: 12 }}>
              <HelpfulBtn>👍 有帮助 ({r.helpfulCount || 0})</HelpfulBtn>
            </div>
          </ReviewCard>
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
        <div style={{ display: 'grid', gap: '1.2rem', paddingTop: '0.8rem' }}>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontWeight: 500, fontSize: '1.3rem' }}>评分</label>
            <Rate value={newRating} onChange={setNewRating} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontWeight: 500, fontSize: '1.3rem' }}>评价内容 *</label>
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
