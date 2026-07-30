'use client';

/**
 * Apify Actor 详情页容器（已迁移至 Refine 数据层）
 */

import {
  ArrowLeftOutlined, CaretRightOutlined, CodeOutlined, SettingOutlined,
  ApiOutlined, InfoCircleOutlined, FormOutlined, BarsOutlined,
  BuildOutlined, LinkOutlined, LineChartOutlined, BugOutlined,
  UnorderedListOutlined, StarOutlined, DownOutlined, CopyOutlined,
} from '@ant-design/icons';
import { useOne, useUpdate, useCustomMutation } from '@refinedev/core';
import {
  Button, Segmented, Dropdown, message, Tag, Tabs,
  Input, Typography, Avatar, Space, Card, Row, Col, Form, Flex,
} from 'antd';
import type { MenuProps, TabsProps } from 'antd';
import { Suspense, useState } from 'react';
import { useParams, useNavigate, Outlet, useLocation } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';
import PageLoader from '@/components/page-loader';
import type { Actor } from '@/types';

/* ================================================================
   常量
   ================================================================ */

const { Title, Text } = Typography;

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  active: '启用',
  paused: '停用',
  deprecated: '弃用',
};

const API_MENU_ITEMS: MenuProps['items'] = [
  { key: 'copy-id', label: '复制 Actor ID' },
  { key: 'copy-url', label: '复制 API URL' },
  { type: 'divider' },
  { key: 'endpoints', label: 'API 控制台' },
];

const CODE_TEMPLATES: Record<string, string> = {
  crawlee: 'import { CheerioCrawler } from \'crawlee\';\n\nconst { startUrls } = context.input;\nconst crawler = new CheerioCrawler({ maxRequestsPerCrawl: 10, async requestHandler({ request, $, log }) { const title = $(\'title\').text(); await context.run.pushData({ url: request.url, title }); } });\nawait crawler.run(startUrls || [\'https://example.com\']);\nreturn { success: true };',
};

const TEMPLATES = [
  { type: 'crawlee', label: 'Crawlee (爬虫)', icon: '🕷', desc: '使用 Crawlee 框架构建网页爬虫，自动管理请求队列和并发' },
];

/* ================================================================
   Tab 配置
   ================================================================ */

interface TabDef {
  path: string
  label: string
  icon: React.ReactNode
  badge?: number
}

const TAB_ICON: Record<string, React.ReactNode> = {
  source: <CodeOutlined />,
  settings: <SettingOutlined />,
  endpoints: <ApiOutlined />,
  information: <InfoCircleOutlined />,
  input: <FormOutlined />,
  runs: <BarsOutlined />,
  builds: <BuildOutlined />,
  versions: <BuildOutlined />,
  integrations: <LinkOutlined />,
  monitoring: <LineChartOutlined />,
  statistics: <LineChartOutlined />,
  issues: <BugOutlined />,
  'saved-tasks': <UnorderedListOutlined />,
  reviews: <StarOutlined />,
};

const TAB_LABEL: Record<string, string> = {
  source: '源代码',
  settings: '设置',
  endpoints: '接口',
  information: '信息',
  input: '输入',
  runs: '运行记录',
  builds: '构建版本',
  versions: '版本',
  integrations: '集成',
  monitoring: '监控',
  statistics: '统计',
  issues: '问题',
  'saved-tasks': '已保存任务',
  reviews: '评价',
};

const TAB_PATHS = [
  'source', 'input', 'runs', 'builds', 'versions',
  'integrations', 'monitoring', 'statistics', 'saved-tasks',
  'endpoints', 'information', 'settings',
];

/* ── 工具函数 ── */

function isRunDetailPath(segments: string[]): boolean {
  const idx = segments.indexOf('runs');
  return idx >= 0 && idx < segments.length - 1;
}

/* ================================================================
   样式组件
   ================================================================ */

const Section = styled.div`
  padding: 28px;
`;

const SectionCompact = styled.div`
  padding: 0 24px 24px;
  max-width: 900px;
`;

const CreateTitle = styled(Title)`
  margin: 0;
  font-weight: 650;
`;

const NotFoundWrap = styled.div`
  padding: 24px;
  text-align: center;
`;

const RunDetailShell = styled.div`
  min-height: 100vh;
`;

const HeaderArea = styled.div`
  padding: 28px;
`;

const HeaderTitle = styled(Title)`
  margin: 0;
  font-weight: 650;
  flex: 1;
`;

const TabBar = styled.div`
  background: ${THEME.bgMuted};
  border-top: 1px solid ${THEME.sep};
  border-bottom: 1px solid ${THEME.sep};
  padding: 0 16px;
`;

/* ════════════════════════════════════════════════════════════════
   新建执行器
   ════════════════════════════════════════════════════════════════ */

function CreateActorView() {
  const navigate = useNavigate();
  const [newType, setNewType] = useState('crawlee');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const r = await fetch('/api/actors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          sourceType: newType,
          sourceCode: CODE_TEMPLATES[newType] || '',
        }),
      });
      const j = await r.json();
      if (j.error_code === 0) navigate(`/apify/actors/${j.data.id}/source`);
      else { message.error(j.msg || '创建失败'); setCreating(false); }
    } catch { setCreating(false); }
  };

  return (
    <Section>
      <Flex align="center" gap={8}>
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/actors')} />
        <CreateTitle level={3}>创建执行器</CreateTitle>
      </Flex>

      <SectionCompact>
        <Text strong style={{ display: 'block', marginBottom: 12 }}>选择模板</Text>

        <Row gutter={[8, 8]} style={{ marginBottom: 24 }}>
          {TEMPLATES.map(t => (
            <Col key={t.type} xs={24} sm={12} md={8}>
              <Card
                size="small"
                style={{
                  border: `2px solid ${newType === t.type ? THEME.primary : THEME.border}`,
                  background: newType === t.type ? '#f0f5ff' : undefined,
                  cursor: 'pointer',
                }}
                onClick={() => setNewType(t.type)}
              >
                <div style={{ fontSize: 20, marginBottom: 4 }}>{t.icon}</div>
                <Text strong style={{ fontSize: 13 }}>{t.label}</Text>
                <Text type="secondary" style={{ display: 'block', fontSize: 12, lineHeight: 1.4 }}>
                  {t.desc}
                </Text>
              </Card>
            </Col>
          ))}
        </Row>

        <Text strong style={{ display: 'block', marginBottom: 16 }}>基本信息</Text>

        <Form layout="vertical" style={{ maxWidth: 500 }}>
          <Form.Item label="名称" required>
            <Input
              placeholder="输入执行器名称"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
              autoFocus
            />
          </Form.Item>
          <Form.Item label="描述（可选）">
            <Input.TextArea
              placeholder="执行器功能描述..."
              value={newDesc}
              onChange={e => setNewDesc(e.target.value)}
              rows={3}
            />
          </Form.Item>
          <Form.Item>
            <Button
              type="primary"
              onClick={handleCreate}
              loading={creating}
              disabled={!newName.trim()}
            >
              {creating ? '创建中…' : '创建执行器'}
            </Button>
          </Form.Item>
        </Form>
      </SectionCompact>
    </Section>
  );
}

/* ════════════════════════════════════════════════════════════════
   未找到提示
   ════════════════════════════════════════════════════════════════ */

function ActorNotFoundView({ actorId }: { actorId: string }) {
  const navigate = useNavigate();
  return (
    <div>
      <HeaderArea>
        <Flex align="center" gap={8} style={{ marginBottom: 8 }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/apify/actors')} />
          <CreateTitle level={3}>Actor 不存在</CreateTitle>
        </Flex>
        <Text type="secondary">
          ID: {actorId} — 未找到该执行器，可能已被删除。
        </Text>
      </HeaderArea>
      <NotFoundWrap>
        <Text>
          请检查执行器 ID 是否正确，或返回
          <Button type="link" onClick={() => navigate('/apify/actors')} style={{ padding: '0 4px' }}>
            执行器列表
          </Button>。
        </Text>
      </NotFoundWrap>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   运行详情外壳
   ════════════════════════════════════════════════════════════════ */

function ActorRunDetailShell() {
  return (
    <RunDetailShell>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </RunDetailShell>
  );
}

/* ════════════════════════════════════════════════════════════════
   页面 Tab 栏
   ════════════════════════════════════════════════════════════════ */

function ActorTabsBar({
  tabs, currentTab, actorId, actor, onNavigate, onStart, running,
}: {
  tabs: TabDef[]
  currentTab: string
  actorId: string
  actor: {
    totalRuns?: number
    name: string
    icon?: string
    isPublic?: boolean
    description?: string
    createdBy?: string
    status?: string
  }
  onNavigate: (path: string) => void
  onStart: () => void
  running?: boolean
}) {
  const slug = actor?.name ? actor.name.toLowerCase().replace(/\s+/g, '-') : actorId;
  const owner = actor?.createdBy || 'system';
  const { mutateAsync: updateActor } = useUpdate();
  const [actorStatus, setActorStatus] = useState(actor?.status || 'draft');

  const handleStatusChange = async (val: string) => {
    if (!actorId || val === actorStatus) return;
    try {
      await updateActor({
        resource: 'actors',
        id: actorId,
        values: { status: val },
      });
      setActorStatus(val);
      message.success(`已切换为 ${STATUS_LABELS[val] || val}`);
    } catch {
      message.error('请求失败');
    }
  };

  const handleApiMenuClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'endpoints') onNavigate(`/apify/actors/${actorId}/endpoints`);
    if (key === 'copy-id') {
      navigator.clipboard?.writeText(actorId || '').then(
        () => message.success('Actor ID 已复制'),
        () => {},
      );
    }
    if (key === 'copy-url') {
      navigator.clipboard?.writeText(`${window.location.origin}/api/actors/${actorId}`).then(
        () => message.success('API URL 已复制'),
        () => {},
      );
    }
  };

  const tabItems: TabsProps['items'] = tabs.map(tab => ({
    key: tab.path,
    label: (
      <Flex align="center" gap={4}>
        <span style={{ display: 'inline-flex', lineHeight: 1 }}>{tab.icon}</span>
        <span>{tab.label}</span>
      </Flex>
    ),
  }));

  return (
    <>
      {/* 头部信息区 */}
      <HeaderArea>
        <Flex align="center" gap={8} style={{ marginBottom: 8 }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => onNavigate('/apify/actors')} title="返回列表" />
          <Avatar
            size={24}
            shape="square"
            src={actor.icon}
            style={{ borderRadius: 6, flexShrink: 0, background: THEME.chipBg, color: THEME.textMuted, fontSize: 16 }}
          >
            {actor.name?.charAt(0) || 'A'}
          </Avatar>
          <HeaderTitle level={3}>
            {actor.name || actorId}
          </HeaderTitle>
          <Tag>{actor.isPublic ? 'Public' : 'Private'}</Tag>
          <Segmented
            size="small"
            value={actorStatus}
            onChange={handleStatusChange}
            options={['draft', 'active', 'paused', 'deprecated'].map(k => ({
              value: k,
              label: STATUS_LABELS[k],
            }))}
          />
          <Space>
            <Button type="primary" icon={<CaretRightOutlined />} onClick={onStart} loading={running}>
              启动
            </Button>
            <Button>保存为新任务</Button>
            <Dropdown menu={{ items: API_MENU_ITEMS, onClick: handleApiMenuClick }} trigger={['click']}>
              <Button>
                API <DownOutlined />
              </Button>
            </Dropdown>
          </Space>
        </Flex>

        <Flex align="center" gap={8} wrap="wrap" style={{ minHeight: 24 }}>
          <Text style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: 12, color: THEME.textMuted }}>
            {owner}/{slug}
          </Text>
          <Button
            type="text"
            size="small"
            icon={<CopyOutlined />}
            onClick={() => navigator.clipboard?.writeText(`${owner}/${slug}`)}
            style={{ color: THEME.textMuted }}
          />
          <Text type="secondary">· 创建者：{owner}</Text>
        </Flex>

        <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
          {actor.description || '+ 添加描述...'}
        </Text>
      </HeaderArea>

      {/* 标签栏 */}
      <TabBar>
        <Tabs
          activeKey={currentTab}
          onChange={(key) => onNavigate(`/apify/actors/${actorId}/${key}`)}
          items={tabItems}
          tabBarStyle={{ margin: 0 }}
          size="small"
        />
      </TabBar>

      {/* 子路由内容区 */}
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </>
  );
}

/* ════════════════════════════════════════════════════════════════
   主页面
   ════════════════════════════════════════════════════════════════ */

export default function ActorDetailPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isNew = pathname.endsWith('/new');
  const { mutateAsync: customMutate } = useCustomMutation();

  // ── Refine useOne：获取 Actor 详情 ──
  const { query: _q, result: _r } = useOne<Actor>({
    resource: 'actors',
    id: actorId!,
    queryOptions: { enabled: !!actorId && !isNew },
  });
  const { isLoading, isError } = _q ?? {};
  const actor = (_r ?? null) as Actor | null;
  const loading = isLoading;
  const notFound = isError;

  const [running, setRunning] = useState(false);

  // 新建执行器
  if (isNew) return <CreateActorView />;

  // 加载中
  if (loading) return <PageLoader />;

  // 未找到
  if (notFound || !actor) {
    if (!actorId) return <PageLoader />;
    return <ActorNotFoundView actorId={actorId} />;
  }

  // 运行详情子页（不显示头部和标签）
  const segments = pathname.split('/');
  if (isRunDetailPath(segments)) return <ActorRunDetailShell />;

  const tabList: TabDef[] = TAB_PATHS.map(p => ({
    path: p,
    label: TAB_LABEL[p] || p,
    icon: TAB_ICON[p],
  }));

  const currentTab = tabList.find(t => segments.includes(t.path))?.path || 'source';

  const handleStart = async () => {
    setRunning(true);
    try {
      const result = await customMutate({
        url: `/actors/${actorId}/runs`,
        method: 'post',
        values: { input: {} },
      });
      const runId = (result?.data as Record<string, unknown> | undefined)?.runId;
      setTimeout(
        () => navigate(`/apify/actors/${actorId}/runs/${runId}#log`),
        500,
      );
    } catch {
      setRunning(false);
    }
  };

  return (
    <ActorTabsBar
      tabs={tabList}
      currentTab={currentTab}
      actorId={actorId!}
      actor={actor}
      onNavigate={navigate}
      onStart={handleStart}
      running={running}
    />
  );
}
