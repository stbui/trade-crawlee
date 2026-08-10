'use client';

/**
 * Settings 设置页 — antd 重构
 *
 * 数据来源:
 * - 账户: GET /v2/users/me + PUT /v2/users/me
 * - 安全: GET /v2/api-tokens + POST/DELETE
 * - 通知: GET/PUT /v2/notification-preferences
 */

import { api } from "@/utils/resource";
import {
  UserOutlined, SafetyOutlined, ApiOutlined, TeamOutlined, BellOutlined, GiftOutlined,
  PlusOutlined, CopyOutlined, DeleteOutlined, KeyOutlined, SettingOutlined,
} from '@ant-design/icons';
import { useList, useCustom, useCustomMutation } from '@refinedev/core';
import { FORM_MAX_W } from '@/components/lib/styles';
import { cn } from '@/components/lib/cn';
import {
  App, Button, Input, Switch, Tabs, Card, Typography, Space, Tag, Form, Spin, Empty, Modal, Flex, Row, Col,
} from 'antd';
import { useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { DetailSkeleton, Page } from '@/components';
import { apiFetch } from '../../lib/api-client';


const { Text, Title, Paragraph } = Typography;

// ─── 账户 Tab ───

function AccountTab() {
  const { message } = App.useApp();
  const { query: pq } = useCustom({ url: 'users/me', method: 'get' });
  const { mutateAsync: updateProfile } = useCustomMutation();
  const profile = (pq?.data ?? {}) as any;
  const loading = pq?.isLoading ?? false;
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      await updateProfile({ url: '/users/me', method: 'put', values });
      message.success('已保存');
    } catch (err: any) {
      if (err?.message) message.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <DetailSkeleton />;

  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">账户设置</Title>
      <Card size="small" className="mb-4">
        <Form
          form={form}
          layout="vertical"
          initialValues={{ email: profile?.email, username: profile?.username, timezone: profile?.timezone }}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="email" label="邮箱" rules={[{ type: 'email', message: '请输入有效邮箱' }]}>
                <Input placeholder="your@email.com" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="username" label="用户名">
                <Input placeholder="用户名" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="timezone" label="时区">
            <Input placeholder="Asia/Shanghai (UTC+8)" />
          </Form.Item>
          <Button type="primary" onClick={handleSave} loading={saving}>保存</Button>
        </Form>
      </Card>

      <Title level={5} className="font-semibold text-lg leading-7 text-body">危险操作</Title>
      <Card size="small">
        <Flex justify="space-between" align="center">
          <div>
            <Text strong>删除账户</Text>
            <br />
            <Text type="secondary" className="text-xs">永久删除账户及所有数据</Text>
          </div>
          <Button danger onClick={() => Modal.confirm({
            title: '确认删除',
            content: '此操作不可恢复，确定要删除账户吗？',
            okText: '确认删除',
            okType: 'danger',
            onOk: () => message.warning('请联系管理员'),
          })}>删除</Button>
        </Flex>
      </Card>
    </div>
  );
}

// ─── 安全 Tab ───

function SecurityTab() {
  const { message, modal } = App.useApp();
  const { query: _tq, result: _tr } = useList<any>({ resource: 'tokens', pagination: { mode: 'off' } });
  const tokenData = (_tr?.data ?? []) as any[];
  const tokenLoading = _tq?.isLoading ?? false;
  const refreshTokens = _tq?.refetch ?? (() => {});
  const [newTokenName, setNewTokenName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  const tokens = (tokenData as any)?.items ?? [];

  const handleCreate = async () => {
    if (!newTokenName.trim()) { message.warning('请输入令牌名称'); return; }
    setCreating(true);
    try {
      const j = await apiFetch<{ token?: string }>(api.apiTokens, {
        method: 'POST',
        body: JSON.stringify({ name: newTokenName.trim() }),
      });
      const fullToken = j?.token || '';
      if (fullToken) {
        setCreatedToken(fullToken);
      }
      setNewTokenName('');
      refreshTokens();
    } catch { /* apiFetch 已提示错误 */ }
    finally { setCreating(false); }
  };

  const handleDelete = (id: string) => {
    modal.confirm({
      title: '确认删除',
      content: '删除后该 Token 将立即失效',
      okText: '删除', okType: 'danger',
      onOk: async () => {
        try {
          await apiFetch(api.apiToken(id), { method: 'DELETE' });
          message.success('已删除'); refreshTokens();
        } catch { /* apiFetch 已提示错误 */ }
      },
    });
  };

  const copyToken = (text: string) => {
    navigator.clipboard?.writeText(text);
    message.success('已复制');
  };

  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">安全</Title>
      <Card size="small" className="mb-4">
        <Flex justify="space-between" align="center" className="py-2 border-b border-line">
          <div>
            <Text strong>双因素认证 (2FA)</Text>
            <br /><Text type="secondary" className="text-xs">使用 Authenticator App 增强安全</Text>
          </div>
          <Switch onChange={(c) => message.info(c ? '2FA 功能开发中' : '已关闭')} />
        </Flex>
        <Flex justify="space-between" align="center" className="py-2">
          <div>
            <Text strong>活跃会话</Text>
            <br /><Text type="secondary" className="text-xs">当前 1 个活跃会话</Text>
          </div>
          <Button size="small" danger onClick={() => message.warning('功能开发中')}>全部退出</Button>
        </Flex>
      </Card>

      <Title level={5} className="font-semibold text-lg leading-7 text-body">API 令牌</Title>
      <Card size="small">
        <div className="mb-4">
          <Text type="secondary" className="text-xs block mb-1">新建 Token</Text>
          <Flex gap={8}>
            <Input placeholder="令牌名称" value={newTokenName} onChange={e => setNewTokenName(e.target.value)} />
            <Button type="primary" icon={<PlusOutlined />} onClick={handleCreate} loading={creating}>生成</Button>
          </Flex>
        </div>

        {tokenLoading ? (
          <div className="p-8 text-center"><Spin /></div>
        ) : tokens.length === 0 ? (
          <Empty description="暂无 Token" />
        ) : (
          tokens.map((t: any) => (
            <Card key={t.id} size="small" className="mb-2 bg-bg-muted">
              <Flex align="center" gap={12}>
                <KeyOutlined className="text-base text-muted" />
                <div className="flex-1">
                  <Text strong className="text-sm">{t.name || 'Default Token'}</Text>
                  <br />
                  <Tag color="green" className="text-xs">启用</Tag>
                  <Text type="secondary" className="text-xs ml-2">ID: {t.id}</Text>
                </div>
                <div className="max-w-[200px] overflow-hidden whitespace-nowrap rounded-md bg-chip px-2 py-1 font-mono text-xs text-ellipsis">
                  {t.token ?? 'apify_api_••••••'}
                </div>
                <Space size="small">
                  <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(t.id)} />
                </Space>
              </Flex>
            </Card>
          ))
        )}
      </Card>

      {/* 新建 Token 成功后弹窗显示完整 Token */}
      <Modal
        title="Token 已创建"
        open={!!createdToken}
        onCancel={() => setCreatedToken(null)}
        footer={[
          <Button key="copy" type="primary" icon={<CopyOutlined />} onClick={() => {
            if (createdToken) copyToken(createdToken);
          }}>
            复制 Token
          </Button>,
          <Button key="close" onClick={() => setCreatedToken(null)}>
            关闭
          </Button>,
        ]}
      >
        <Paragraph type="secondary">请立即复制该 Token，关闭后将无法再次查看完整内容。</Paragraph>
        <div className="break-all rounded-md bg-bg-muted px-4 py-3 font-mono text-sm">
          {createdToken}
        </div>
      </Modal>
    </div>
  );
}

// ─── 集成 Tab ───

function IntegrationsTab() {
  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">已连接集成</Title>
      <Card size="small">
        <Empty description="暂无集成配置" />
      </Card>
    </div>
  );
}

// ─── 组织 Tab ───

function OrganizationsTab() {
  const { query: pq } = useCustom({ url: 'users/me', method: 'get' });
  const profile = (pq?.data ?? {}) as any;
  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">组织</Title>
      <Card size="small" className="mb-4">
        <Flex justify="space-between" align="center">
          <div>
            <Text strong className="text-sm">个人账户</Text>
            <br /><Text type="secondary">{profile?.username || '用户'} 的个人工作空间</Text>
          </div>
          <Tag color="blue">个人</Tag>
        </Flex>
      </Card>
      <Card size="small">
        <Text strong>创建新组织</Text>
        <br /><Text type="secondary" className="text-xs block mb-2">组织功能开发中</Text>
        <Button icon={<TeamOutlined />} disabled>创建组织</Button>
      </Card>
    </div>
  );
}

// ─── 通知 Tab ───

function NotificationsTab() {
  const { message } = App.useApp();
  const { query: nq } = useCustom({ url: 'notification-preferences', method: 'get' });
  const { mutateAsync: updateNotifPrefs } = useCustomMutation();
  const prefs = (nq?.data ?? {}) as any;
  const loading = nq?.isLoading ?? false;

  const NOTIF_ITEMS = [
    { key: 'email' as const, label: '邮件通知', desc: '接收重要事件邮件提醒' },
    { key: 'daily' as const, label: '日报', desc: '每天早上 9:00 发送运行统计' },
    { key: 'runAlert' as const, label: '运行告警', desc: 'Actor 失败时立即通知' },
    { key: 'billing' as const, label: '账单告警', desc: '用量超额时通知' },
    { key: 'product' as const, label: '产品更新', desc: '新功能和改进公告' },
  ];

  const handleToggle = async (key: string, checked: boolean) => {
    try {
      await updateNotifPrefs({ url: '/notification-preferences', method: 'put', values: { [key]: checked } });
      message.success(checked ? '已开启' : '已关闭');
    } catch (err: any) {
      message.error(err?.message || '操作失败');
    }
  };

  if (loading) return <DetailSkeleton />;

  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">通知偏好</Title>
      <Card size="small">
        {NOTIF_ITEMS.map((item, i, arr) => (
          <Flex
            key={item.key}
            justify="space-between"
            align="center"
            className={cn('py-3', i < arr.length - 1 && 'border-b border-line')}
          >
            <div>
              <Text strong>{item.label}</Text>
              <br /><Text type="secondary" className="text-xs">{item.desc}</Text>
            </div>
            <Switch
              checked={prefs?.[item.key] ?? false}
              onChange={(c) => handleToggle(item.key, c)}
            />
          </Flex>
        ))}
      </Card>
    </div>
  );
}

// ─── 邀请 Tab ───

function ReferralsTab() {
  const { message } = App.useApp();
  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">推荐计划</Title>
      <Card size="small">
        <Empty description="自托管版暂不支持推荐计划" />
      </Card>
    </div>
  );
}

// ─── 系统 Tab ───

function SystemTab() {
  const { message } = App.useApp();
  const { query: configQ, result: configR } = useCustom<any>({ url: 'settings/workspace', method: 'get' });
  const { mutateAsync: updateConfig } = useCustomMutation();
  const config = (configR?.data ?? {}) as any;
  const loading = configQ?.isLoading ?? false;
  const [form] = Form.useForm();

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      await updateConfig({
        url: '/settings/workspace',
        method: 'put',
        values: { workspaceDir: values.workspaceDir || '', sdkPath: values.sdkPath || '' },
      });
      message.success('系统配置已保存');
      configQ?.refetch();
    } catch (err: any) {
      if (err?.message) message.error(err.message);
    }
  };

  const handleReset = () => {
    form.setFieldsValue({ workspaceDir: '', sdkPath: '' });
  };

  if (loading) return <DetailSkeleton />;

  return (
    <div className={FORM_MAX_W}>
      <Title level={5} className="font-semibold mt-6 text-lg leading-7 text-body">Actor 工作区</Title>
      <Card size="small" className="mb-4">
        <Paragraph type="secondary" className="text-sm mb-4">
          配置 Actor 源码文件系统的存储路径。留空则使用环境变量或默认路径。
        </Paragraph>
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            workspaceDir: config?.workspaceDir || '',
            sdkPath: config?.sdkPath || '',
          }}
        >
          <Form.Item
            name="workspaceDir"
            label="工作区目录"
            tooltip="Actor 源码文件的根目录，例如 /data/actors"
          >
            <Input placeholder="默认为 data/actors/" />
          </Form.Item>
          <Form.Item
            name="sdkPath"
            label="SDK 文件路径"
            tooltip="Actor 运行时所需的 SDK 入口文件"
          >
            <Input placeholder="默认为 data/actors/sdk/actor-kit.mjs" />
          </Form.Item>
          <Space>
            <Button type="primary" onClick={handleSave}>保存</Button>
            <Button onClick={handleReset}>恢复默认</Button>
          </Space>
        </Form>
      </Card>
    </div>
  );
}

// ─── Tab 配置 ───

const TABS = [
  { key: 'account', label: '账户', icon: <UserOutlined />, component: <AccountTab /> },
  { key: 'security', label: '安全', icon: <SafetyOutlined />, component: <SecurityTab /> },
  { key: 'integrations', label: '集成', icon: <ApiOutlined />, component: <IntegrationsTab /> },
  { key: 'organizations', label: '组织', icon: <TeamOutlined />, component: <OrganizationsTab /> },
  { key: 'notifications', label: '通知', icon: <BellOutlined />, component: <NotificationsTab /> },
  { key: 'system', label: '系统', icon: <SettingOutlined />, component: <SystemTab /> },
  { key: 'referrals', label: '邀请', icon: <GiftOutlined />, component: <ReferralsTab /> },
];

// ─── 主页面 ───

export default function SettingsPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const curKey = TABS.find(t => pathname.endsWith(`/${t.key}`))?.key || 'account';

  const onTabChange = (key: string) => {
    navigate(`/apify/settings/${key}`, { replace: true });
  };

  return (
    <Page
      title="设置"
      description="管理账户、安全和偏好设置。"
      tabs={TABS.map(t => ({ key: t.key, label: t.label, icon: t.icon }))}
      activeTab={curKey}
      onTabChange={onTabChange}
    >
      {TABS.find(t => t.key === curKey)?.component}
    </Page>
  );
}
