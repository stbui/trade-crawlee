'use client';

/**
 * Actor Settings 页 — 1:1 对标 Apify 独立 Settings Tab
 *
 * 包含：
 *   - 通用设置（名称、描述、状态）
 *   - 运行配置（超时、重试、并发、内存）
 *   - 环境变量
 *   - 构建配置（Node 版本）
 */

import { SaveOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { useOne, useUpdate } from '@refinedev/core';
import {
  Card, Input, InputNumber, Button, Select, message, Form, Segmented,
  Typography, Divider, Space,
} from 'antd';
import { useState, useEffect } from 'react';
import { useParams } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLayout from '@/components/page-layout';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

const T = THEME;

/* ================================================================
   样式
   ================================================================ */

const PageWrap = styled.div`
  padding: 2.4rem;
  max-width: 720px;
`;

const EnvRow = styled.div`
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.5rem;
`;

const SectionTitle = styled(Typography.Title)`
  && {
    margin-top: 0;
    margin-bottom: 1.6rem;
  }
`;

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  active: '启用',
  paused: '停用',
  deprecated: '弃用',
};

/* ================================================================
   环境变量 KV 编辑器
   ================================================================ */

function EnvEditor({
  value,
  onChange,
}: {
  value: { key: string; value: string }[]
  onChange: (v: { key: string; value: string }[]) => void
}) {
  const rows = value || [];
  const update = (i: number, patch: Partial<{ key: string; value: string }>) => {
    const next = [...rows];
    next[i] = { ...next[i], ...patch };
    onChange(next);
  };
  return (
    <div>
      {rows.length === 0 && (
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: '0.8rem', fontSize: '1.2rem' }}>
          暂无环境变量
        </Typography.Text>
      )}
      {rows.map((r, i) => (
        <EnvRow key={i}>
          <Input
            value={r.key}
            onChange={e => update(i, { key: e.target.value })}
            placeholder="KEY"
            style={{ flex: 1, fontFamily: 'monospace', fontSize: '1.2rem' }}
          />
          <Input
            value={r.value}
            onChange={e => update(i, { value: e.target.value })}
            placeholder="VALUE"
            style={{ flex: 1, fontFamily: 'monospace', fontSize: '1.2rem' }}
          />
          {rows.length > 1 && (
            <Button type="text" size="small" danger icon={<DeleteOutlined />}
              onClick={() => onChange(rows.filter((_, idx) => idx !== i))} />
          )}
        </EnvRow>
      ))}
      <Button type="dashed" size="small" icon={<PlusOutlined />}
        onClick={() => onChange([...rows, { key: '', value: '' }])}
        style={{ fontSize: '1.1rem' }}>
        添加变量
      </Button>
    </div>
  );
}

/* ================================================================
   主组件
   ================================================================ */

export default function ActorSettingsPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const { query: _q, result: _r } = useOne<Actor>({ resource: 'actors', id: actorId!, queryOptions: { enabled: !!actorId } });
  const { isLoading, refetch } = _q ?? {};
  const actor = _r ?? null;
  const loading = isLoading;
  const refresh = refetch;
  const notFound = !actor && !loading;
  const [form] = Form.useForm();

  // 状态
  const [saving, setSaving] = useState(false);
  const [actorName, setActorName] = useState('');
  const [description, setDescription] = useState('');
  const [actorStatus, setActorStatus] = useState('draft');
  const [timeoutSec, setTimeoutSec] = useState(300);
  const [maxRetries, setMaxRetries] = useState(3);
  const [maxConcurrency, setMaxConcurrency] = useState(1);
  const [memoryMb, setMemoryMb] = useState(512);
  const [envVars, setEnvVars] = useState<{ key: string; value: string }[]>([]);

  // 加载数据
  useEffect(() => {
    if (!actor) return;
    setActorName(actor.name || '');
    setDescription(actor.description || '');
    setActorStatus(actor.status || 'draft');
    const rc = actor.runConfig || {};
    if (rc.timeoutSec) setTimeoutSec(rc.timeoutSec);
    if (rc.maxRetries) setMaxRetries(rc.maxRetries);
    if (rc.maxConcurrency) setMaxConcurrency(rc.maxConcurrency);
    if (rc.memoryLimitMb) setMemoryMb(rc.memoryLimitMb);
    if (actor.envVars) {
      try {
        setEnvVars(
          typeof actor.envVars === 'string'
            ? JSON.parse(actor.envVars)
            : (actor.envVars as unknown as { key: string; value: string }[]),
        );
      } catch { /* ignore */ }
    }

    form.setFieldsValue({
      timeoutSec: rc.timeoutSec || 300,
      maxRetries: rc.maxRetries || 3,
      maxConcurrency: rc.maxConcurrency || 1,
      memoryMb: rc.memoryLimitMb || 512,
    });
  }, [actor]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: actorName,
        description,
        status: actorStatus,
        runConfig: { timeoutSec, maxRetries, maxConcurrency, memoryLimitMb: memoryMb },
      };
      const r = await fetch(`/api/actors/${actorId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (j.error_code === 0) {
        message.success('设置保存成功');
        refresh();
      } else {
        message.error(j.msg || '保存失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLayout><PageLoader /></PageLayout>;
  if (notFound) return (
    <PageLayout>
      <div style={{ padding: 80, textAlign: 'center' }}>
        <Typography.Text type="secondary">Actor 不存在</Typography.Text>
      </div>
    </PageLayout>
  );
  if (!actor) return <PageLayout><PageLoader /></PageLayout>;

  return (
    <PageLayout>
      <PageWrap>
        <SectionTitle level={4}>设置</SectionTitle>

        {/* ─── 通用设置 ─── */}
        <Card title="通用设置" size="small" style={{ marginBottom: '1.6rem' }}>
          <Form layout="vertical" style={{ maxWidth: 600 }}>
            <Form.Item label="名称">
              <Input
                value={actorName}
                onChange={e => setActorName(e.target.value)}
                placeholder="执行器名称"
                style={{ fontSize: '1.2rem' }}
              />
            </Form.Item>
            <Form.Item label="描述">
              <Input.TextArea
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="添加描述..."
                rows={3}
                style={{ fontSize: '1.2rem' }}
              />
            </Form.Item>
            <Form.Item label="状态">
              <Segmented
                value={actorStatus}
                onChange={v => setActorStatus(v as string)}
                options={['draft', 'active', 'paused', 'deprecated'].map(k => ({
                  value: k,
                  label: STATUS_LABELS[k] || k,
                }))}
              />
            </Form.Item>
          </Form>
        </Card>

        {/* ─── 运行配置 ─── */}
        <Card title="运行配置" size="small" style={{ marginBottom: '1.6rem' }}>
          <Form
            form={form}
            layout="vertical"
            style={{ maxWidth: 600 }}
            onValuesChange={(changed) => {
              if ('timeoutSec' in changed) setTimeoutSec(changed.timeoutSec);
              if ('maxRetries' in changed) setMaxRetries(changed.maxRetries);
              if ('maxConcurrency' in changed) setMaxConcurrency(changed.maxConcurrency);
              if ('memoryMb' in changed) setMemoryMb(changed.memoryMb);
            }}
          >
            <Form.Item name="timeoutSec" label="超时时间"
              rules={[{ required: true, message: '请输入超时时间' }, { type: 'number', min: 1, max: 86400, message: '范围 1~86400 秒' }]}>
              <InputNumber min={1} max={86400} addonAfter="秒" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="maxRetries" label="最大重试次数"
              rules={[{ required: true, message: '请输入重试次数' }, { type: 'number', min: 0, max: 20, message: '范围 0~20 次' }]}>
              <InputNumber min={0} max={20} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="maxConcurrency" label="最大并发数"
              rules={[{ required: true, message: '请输入并发数' }, { type: 'number', min: 1, max: 100, message: '范围 1~100' }]}>
              <InputNumber min={1} max={100} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="memoryMb" label="内存限制"
              rules={[{ required: true, message: '请输入内存限制' }, { type: 'number', min: 64, max: 32768, message: '范围 64~32768 MB' }]}>
              <InputNumber min={64} max={32768} step={64} addonAfter="MB" style={{ width: '100%' }} />
            </Form.Item>
          </Form>
        </Card>

        {/* ─── 环境变量 ─── */}
        <Card title="环境变量" size="small" style={{ marginBottom: '1.6rem' }}>
          <EnvEditor value={envVars} onChange={setEnvVars} />
        </Card>

        {/* ─── 构建配置 ─── */}
        <Card title="构建配置" size="small" style={{ marginBottom: '1.6rem' }}>
          <Form layout="vertical" style={{ maxWidth: 400 }}>
            <Form.Item label="Node.js 版本">
              <Select
                value={actor.nodeVersion || '18'}
                style={{ width: '100%' }}
                options={[
                  { value: '18', label: 'Node.js 18.x' },
                  { value: '20', label: 'Node.js 20.x' },
                  { value: '22', label: 'Node.js 22.x' },
                ]}
                disabled
              />
            </Form.Item>
          </Form>
          <Typography.Text type="secondary" style={{ fontSize: '1.1rem' }}>
            当前使用默认 Docker 镜像构建。如需自定义 Dockerfile，请在源代码文件树中添加 Dockerfile。
          </Typography.Text>
        </Card>

        {/* ─── 保存 ─── */}
        <Divider />
        <Space>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
            保存设置
          </Button>
          <Button onClick={() => { refresh(); message.info('已重置'); }}>
            重置
          </Button>
        </Space>
      </PageWrap>
    </PageLayout>
  );
}
