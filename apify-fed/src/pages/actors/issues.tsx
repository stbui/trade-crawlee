'use client';

/**
 * Actor Issues 页 — 真实数据对接
 */

import { useList, useCreate, useDelete, useCustomMutation } from '@refinedev/core';
import { App, Dropdown, Modal, Input, Select } from 'antd';
import type { MenuProps } from 'antd';
import { useState, useCallback } from 'react';
import { useParams } from 'react-router';
import { ContentContainer, StatusChip , TableSkeleton } from '@/components';
import { cn } from '@/components/lib/cn';
import { TABLE_TH_LG, TD_LG, TD_LG_MUTED, CARD_WRAP } from '@/components/lib/styles';
import PageLoader from '@/components/page-loader';
import type { Issue } from '@/types';

const Dots = () => (
  <svg width="16" height="16" fill="none" viewBox="0 0 20 20">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667"
      d="M3.333 10a.833.833 0 1 0 1.666 0 .833.833 0 0 0-1.666 0M9.167 10a.833.833 0 1 0 1.666 0 .833.833 0 0 0-1.666 0M15 10a.833.833 0 1 0 1.666 0A.833.833 0 0 0 15 10" />
  </svg>
);

const STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  open: { label: '打开',     bg: '#fff0f0', color: '#e03c31' },
  resolved: { label: '已解决', bg: '#e6ffed', color: '#22b455' },
  closed: { label: '已关闭',   bg: '#f5f5f5', color: '#999' },
};

const SEVERITY_META: Record<string, { label: string; bg: string; color: string }> = {
  high: { label: '高',    bg: '#fff0f0', color: '#e03c31' },
  medium: { label: '中',  bg: '#fffbe6', color: '#d48806' },
  low: { label: '低',     bg: '#e6f4ff', color: '#246dff' },
  critical: { label: '严重', bg: '#e03c31', color: '#fff' },
};

export default function ActorIssuesPage() {
  const { message: antMsg } = App.useApp();
  const { actorId } = useParams<{ actorId: string }>();
  const { query: q, result: r } = useList({
    resource: `actors/${actorId}/issues`,
    pagination: { mode: 'off' },
  });
  const { mutateAsync: createIssue } = useCreate();
  const { mutateAsync: deleteIssue } = useDelete();
  const { mutateAsync: updateIssueStatus } = useCustomMutation();
  const loading = q?.isLoading ?? false;

  const [tab, setTab] = useState<'open' | 'resolved' | 'closed'>('open');
  const issues = ((r?.data ?? []) as Issue[]).filter((i: Issue) => i.status === tab);
  const [modalOpen, setModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSeverity, setNewSeverity] = useState('medium');
  const [newDesc, setNewDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async () => {
    if (!newTitle.trim()) { antMsg.warning('请输入 Issue 标题'); return; }
    if (!actorId) return;
    setSubmitting(true);
    try {
      await createIssue({ resource: `actors/${actorId}/issues`, values: { title: newTitle.trim(), severity: newSeverity, description: newDesc.trim() } });
      antMsg.success('Issue 已创建');
      setModalOpen(false);
      setNewTitle(''); setNewSeverity('medium'); setNewDesc('');
    } catch { antMsg.error('创建失败'); }
    finally { setSubmitting(false); }
  };

  const handleAction = useCallback(async (action: string, issue: Issue) => {
    if (!actorId) return;
    try {
      if (action === 'resolve') {
        await updateIssueStatus({ url: `/actors/${actorId}/issues/${issue.id}/status`, method: 'patch', values: { status: 'resolved' } });
        antMsg.success('已标记为 Resolved');
      } else if (action === 'reopen') {
        await updateIssueStatus({ url: `/actors/${actorId}/issues/${issue.id}/status`, method: 'patch', values: { status: 'open' } });
        antMsg.success('已重新打开');
      } else if (action === 'delete') {
        await deleteIssue({ resource: `actors/${actorId}/issues`, id: issue.id });
        antMsg.success('已删除');
      }
    } catch { antMsg.error('操作失败'); }
  }, [actorId, updateIssueStatus, deleteIssue]);

  if (loading) return <TableSkeleton />;

  const counts = ((r?.data ?? []) as Issue[]).reduce((acc: Record<string, number>, i: Issue) => {
    acc[i.status] = (acc[i.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <ContentContainer>
      <div className="mb-6 flex gap-1.5 border-b border-neutral-200">
        {(['open', 'resolved', 'closed'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={cn(
              'mb-[-1px] h-9 cursor-pointer border-0 border-b-2 bg-transparent px-4 text-xl hover:text-neutral-900',
              tab === t ? 'border-primary font-semibold text-neutral-900' : 'border-transparent font-normal text-neutral-500',
            )}
          >
            {t === 'open' ? 'Open' : t === 'resolved' ? 'Resolved' : 'Closed'} ({counts[t] || 0})
          </button>
        ))}
      </div>

      <div className="mb-5 flex items-center justify-between">
        <div className="text-xl text-neutral-500">
          Actor: <code style={{ background: '#f5f5f5', padding: '0.1rem 0.4rem', borderRadius: 3 }}>{actorId}</code>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-transparent bg-primary px-3.5 text-xl font-medium text-white hover:bg-primary-hover">+ Report issue</button>
      </div>

      {issues.length === 0 ? (
        <div className={CARD_WRAP}><div className="px-10 py-16 text-center text-xl text-neutral-500">暂无 {tab} 状态的 Issue</div></div>
      ) : (
        <div className={CARD_WRAP}>
          <table className="w-full border-separate">
            <thead>
              <tr>
                <th className={TABLE_TH_LG}>问题</th>
                <th className={TABLE_TH_LG}>严重程度</th>
                <th className={TABLE_TH_LG}>状态</th>
                <th className={TABLE_TH_LG}>报告人</th>
                <th className={TABLE_TH_LG}>创建时间</th>
                <th className={TABLE_TH_LG}>操作</th>
              </tr>
            </thead>
            <tbody className="[&_tr:hover]:bg-neutral-50 [&_tr:not(:first-child)_td]:border-t [&_tr:not(:first-child)_td]:border-neutral-200">
              {issues.map((i) => {
                const sm = STATUS_META[i.status] || STATUS_META.open;
                const sev = SEVERITY_META[i.severity] || SEVERITY_META.medium;
                const menu: MenuProps['items'] = i.status === 'open'
                  ? [
                    { key: 'resolve', label: '标记已解决' },
                    { key: 'edit', label: '编辑' },
                    { type: 'divider' },
                    { key: 'delete', label: <span style={{ color: '#e03c31' }}>删除</span>, danger: true },
                  ]
                  : [
                    { key: 'reopen', label: '重新打开' },
                    { key: 'delete', label: <span style={{ color: '#e03c31' }}>删除</span>, danger: true },
                  ];
                return (
                  <tr key={i.id}>
                    <td className="px-3.5 py-3.5 align-middle text-xl font-medium text-neutral-900 first:pl-6 last:pr-6">{i.title}</td>
                    <td className={TD_LG}><StatusChip label={sev.label} bg={sev.bg} color={sev.color} /></td>
                    <td className={TD_LG}><StatusChip label={sm.label} bg={sm.bg} color={sm.color} /></td>
                    <td className={TD_LG_MUTED}>{i.reporter}</td>
                    <td className={TD_LG_MUTED}>
                      {i.createdAt ? new Date(i.createdAt).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : '-'}
                    </td>
                    <td className="px-3.5 py-3.5 align-middle text-xl text-neutral-900 text-right first:pl-6 last:pr-6">
                      <Dropdown menu={{ items: menu, onClick: ({ key }) => handleAction(key, i) }} trigger={['click']}>
                        <button className="inline-flex h-[26px] cursor-pointer items-center justify-center rounded-md border border-neutral-200 bg-neutral-100 px-2.5 text-lg font-medium text-neutral-900 hover:bg-neutral-200"><Dots /></button>
                      </Dropdown>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Report Issue 弹窗 */}
      <Modal
        title="Report Issue"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleCreate}
        confirmLoading={submitting}
        okText="提交"
        cancelText="取消"
      >
        <div className="grid gap-5 pt-2">
          <div>
            <label className="block mb-1 font-medium text-sm">标题 *</label>
            <Input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="描述问题..." />
          </div>
          <div>
            <label className="block mb-1 font-medium text-sm">严重程度</label>
            <Select value={newSeverity} onChange={setNewSeverity} className="w-full"
              options={[
                { value: 'critical', label: '严重' },
                { value: 'high', label: '高' },
                { value: 'medium', label: '中' },
                { value: 'low', label: '低' },
              ]} />
          </div>
          <div>
            <label className="block mb-1 font-medium text-sm">详细描述</label>
            <Input.TextArea value={newDesc} onChange={e => setNewDesc(e.target.value)} rows={4} placeholder="补充细节..." />
          </div>
        </div>
      </Modal>
    </ContentContainer>
  );
}
