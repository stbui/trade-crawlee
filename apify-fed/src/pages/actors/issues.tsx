'use client';

/**
 * Actor Issues 页 — 真实数据对接
 */

import { useList, useCreate, useDelete, useCustomMutation } from '@refinedev/core';
import { App, Dropdown, Modal, Input, Select, message as antMsg } from 'antd';
import type { MenuProps } from 'antd';
import { useState, useCallback } from 'react';
import { useParams } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Issue } from '@/types';

const C = THEME;

const Tabs = styled.div`display: flex; gap: 0.4rem; border-bottom: 1px solid ${C.border}; margin-bottom: 1.6rem;`;
const Tab = styled.button<{ $a: boolean }>`
  height: 36px; padding: 0 1rem; font-size: 1.3rem; font-weight: ${p => p.$a ? 600 : 400};
  color: ${p => p.$a ? C.text : C.textMuted}; background: transparent; border: none;
  border-bottom: 2px solid ${p => p.$a ? C.primary : 'transparent'};
  cursor: pointer; margin-bottom: -1px;
  &:hover { color: ${C.text}; }
`;
const Header = styled.div`display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.2rem;`;
const BtnP = styled.button`
  display: inline-flex; align-items: center; gap: 0.4rem;
  border: 1px solid transparent; color: #fff; background: ${C.primary};
  font-size: 1.3rem; font-weight: 500; height: 32px; padding: 0 14px;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #1a5ae0; }
`;
const TableWrap = styled.div`background: ${C.bg}; border: 1px solid ${C.border}; border-radius: 8px; overflow: hidden;`;
const Table = styled.table`width: 100%; border-collapse: separate; border-spacing: 0;`;
const TH = styled.th`
  position: sticky; top: 0; z-index: 5; height: 4.571rem; padding: 0.914rem;
  background: ${C.bgMuted}; border-bottom: 1px solid ${C.border};
  color: ${C.textMuted}; font-size: 1.2rem; font-weight: 400; text-align: left;
  font-family: Inter, sans-serif;
  &:first-child { padding-left: 1.6rem; border-top-left-radius: 12px; }
  &:last-child { padding-right: 1.6rem; border-top-right-radius: 12px; }
  &.r { text-align: right; }
`;
const TBody = styled.tbody`
  tr:not(:first-child) td { border-top: 1px solid ${C.border}; }
  tr:hover { background: ${C.hover}; }
`;
const TD = styled.td`
  padding: 0.914rem; vertical-align: middle; font-size: 1.3rem; color: ${C.text};
  &:first-child { padding-left: 1.6rem; }
  &:last-child { padding-right: 1.6rem; }
  &.muted { color: ${C.textMuted}; }
  &.r { text-align: right; }
`;
const Badge = styled.span<{ $bg: string; $color: string }>`
  display: inline-flex; padding: 0.2rem 0.6rem; border-radius: 4px;
  font-size: 1.2rem; font-weight: 500; background: ${p => p.$bg}; color: ${p => p.$color};
`;
const BtnS = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid ${C.border}; color: ${C.text}; background: ${C.bgMuted};
  font-size: 1.2rem; font-weight: 500; height: 26px; padding: 0 10px;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #e8e8e8; }
`;
const Empty = styled.div`padding: 4rem 2.4rem; text-align: center; color: ${C.textMuted}; font-size: 1.4rem;`;

const Dots = () => (
  <svg width="16" height="16" fill="none" viewBox="0 0 20 20">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.667"
      d="M3.333 10a.833.833 0 1 0 1.666 0 .833.833 0 0 0-1.666 0M9.167 10a.833.833 0 1 0 1.666 0 .833.833 0 0 0-1.666 0M15 10a.833.833 0 1 0 1.666 0A.833.833 0 0 0 15 10" />
  </svg>
);

const STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  open: { label: '打开',     bg: '#fff2f0', color: C.danger },
  resolved: { label: '已解决', bg: '#e6ffed', color: '#22b455' },
  closed: { label: '已关闭',   bg: C.bgMuted, color: C.textMuted },
};

const SEVERITY_META: Record<string, { label: string; bg: string; color: string }> = {
  high: { label: '高',    bg: '#fff2f0', color: C.danger },
  medium: { label: '中',  bg: '#fff7e6', color: C.warn },
  low: { label: '低',     bg: '#e6f4ff', color: C.info },
  critical: { label: '严重', bg: '#f5222d', color: '#fff' },
};

export default function ActorIssuesPage() {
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

  if (loading) return <PageLoader />;

  const counts = ((r?.data ?? []) as Issue[]).reduce((acc: Record<string, number>, i: Issue) => {
    acc[i.status] = (acc[i.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div>
      <Tabs>
        <Tab $a={tab === 'open'} onClick={() => setTab('open')}>Open ({counts.open || 0})</Tab>
        <Tab $a={tab === 'resolved'} onClick={() => setTab('resolved')}>Resolved ({counts.resolved || 0})</Tab>
        <Tab $a={tab === 'closed'} onClick={() => setTab('closed')}>Closed ({counts.closed || 0})</Tab>
      </Tabs>

      <Header>
        <div style={{ fontSize: '1.3rem', color: C.textMuted }}>
          Actor: <code style={{ background: C.bgMuted, padding: '0.1rem 0.4rem', borderRadius: 3 }}>{actorId}</code>
        </div>
        <BtnP onClick={() => setModalOpen(true)}>+ Report issue</BtnP>
      </Header>

      {issues.length === 0 ? (
        <TableWrap><Empty>暂无 {tab} 状态的 Issue</Empty></TableWrap>
      ) : (
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <TH style={{ width: '50%' }}>问题</TH>
                <TH>严重程度</TH>
                <TH>状态</TH>
                <TH>报告人</TH>
                <TH>创建时间</TH>
                <TH className="r">操作</TH>
              </tr>
            </thead>
            <TBody>
              {issues.map((i) => {
                const sm = STATUS_META[i.status] || STATUS_META.open;
                const sev = SEVERITY_META[i.severity] || SEVERITY_META.medium;
                const menu: MenuProps['items'] = i.status === 'open'
                  ? [
                    { key: 'resolve', label: '标记已解决' },
                    { key: 'edit', label: '编辑' },
                    { type: 'divider' },
                    { key: 'delete', label: <span style={{ color: C.danger }}>删除</span>, danger: true },
                  ]
                  : [
                    { key: 'reopen', label: '重新打开' },
                    { key: 'delete', label: <span style={{ color: C.danger }}>删除</span>, danger: true },
                  ];
                return (
                  <tr key={i.id}>
                    <TD style={{ fontWeight: 500 }}>{i.title}</TD>
                    <TD><Badge $bg={sev.bg} $color={sev.color}>{sev.label}</Badge></TD>
                    <TD><Badge $bg={sm.bg} $color={sm.color}>{sm.label}</Badge></TD>
                    <TD className="muted">{i.reporter}</TD>
                    <TD className="muted">
                      {i.createdAt ? new Date(i.createdAt).toLocaleString('sv-SE').replace('T', ' ').slice(0, 16) : '-'}
                    </TD>
                    <TD className="r">
                      <Dropdown menu={{ items: menu, onClick: ({ key }) => handleAction(key, i) }} trigger={['click']}>
                        <BtnS><Dots /></BtnS>
                      </Dropdown>
                    </TD>
                  </tr>
                );
              })}
            </TBody>
          </Table>
        </TableWrap>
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
        <div style={{ display: 'grid', gap: '1.2rem', paddingTop: '0.8rem' }}>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontWeight: 500, fontSize: '1.3rem' }}>标题 *</label>
            <Input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="描述问题..." />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontWeight: 500, fontSize: '1.3rem' }}>严重程度</label>
            <Select value={newSeverity} onChange={setNewSeverity} style={{ width: '100%' }}
              options={[
                { value: 'critical', label: '严重' },
                { value: 'high', label: '高' },
                { value: 'medium', label: '中' },
                { value: 'low', label: '低' },
              ]} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4, fontWeight: 500, fontSize: '1.3rem' }}>详细描述</label>
            <Input.TextArea value={newDesc} onChange={e => setNewDesc(e.target.value)} rows={4} placeholder="补充细节..." />
          </div>
        </div>
      </Modal>
    </div>
  );
}
