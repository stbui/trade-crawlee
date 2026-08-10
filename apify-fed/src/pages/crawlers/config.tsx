'use client';

/**
 * 爬虫配置页（整站采集独立实体）— 仅采集侧配置
 *
 * 数据源：crawler 对象；保存走 PUT /v2/crawlers/:id（原 SiteConfigPanel 迁移）。
 * 解析任务（parseTasks）与菜单分类规则（categoryRules）在「解析任务」tab 配置。
 */

import { App, Button, Card, Col, Empty, Form, Input, InputNumber, Row, Select, Space, Spin, Switch, Tag, Typography } from 'antd';
import { ClearOutlined, PlusOutlined, MinusCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useBlocker, useParams } from 'react-router';
import { apiFetch } from '@/lib/api-client';
import { api } from "@/utils/resource";
import { fmtBytes } from '@/utils/format';
import type { Crawler } from '@/types';

interface SiteStorageStats {
  snapshots: { count: number; sizeBytes: number };
  attachments: { count: number; doneBytes: number; pending: number; failed: number };
  policy: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
}

const { Text } = Typography;

/** 路由页面：自加载 crawler 后渲染配置表单 */
export default function CrawlerConfigPage() {
  const { crawlerId } = useParams<{ crawlerId: string }>();
  const [crawler, setCrawler] = useState<Crawler | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!crawlerId) return;
      setLoading(true);
      try {
        const data = await apiFetch<Crawler>(api.crawler(crawlerId));
        if (alive) setCrawler(data);
      } catch {
        if (alive) setLoadFailed(true);
      }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [crawlerId, refreshKey]);

  if (loading) {
    return <div style={{ padding: 80, textAlign: 'center' }}><Spin /></div>;
  }
  if (loadFailed || !crawler) return <Empty description="爬虫不存在或加载失败" style={{ padding: 80 }} />;

  return (
    <CrawlerConfigForm
      crawler={crawler}
      onSaved={() => setRefreshKey((k) => k + 1)}
    />
  );
}

function CrawlerConfigForm({ crawler, onSaved }: { crawler: Crawler; onSaved?: () => void }) {
  const { message, modal } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [form] = Form.useForm();

  // 未保存修改时拦截离开（切换 tab / 跳转其他页面）
  const blocker = useBlocker(dirty && !saving);
  useEffect(() => {
    if (blocker?.state !== 'blocked') return;
    modal.confirm({
      title: '有未保存的配置',
      content: '离开将丢失未保存的修改，是否放弃修改并离开？',
      okText: '放弃修改并离开',
      cancelText: '留在本页',
      onOk: () => blocker.proceed?.(),
      onCancel: () => blocker.reset?.(),
    });
  }, [blocker, modal]);

  // 关闭/刷新浏览器窗口的兜底提示
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const initial = {
    startUrls: crawler.startUrls?.length ? crawler.startUrls : [''],
    allowedDomains: crawler.allowedDomains?.length ? crawler.allowedDomains : [''],
    respectRobots: crawler.respectRobots ?? true,
    perHostDelayMs: crawler.perHostDelayMs ?? 800,
    maxConcurrency: crawler.maxConcurrency ?? 5,
    maxPagesPerRun: crawler.maxPagesPerRun ?? 20000,
    refreshIntervalDays: crawler.refreshIntervalDays ?? 7,
    timeoutSec: crawler.timeoutSec ?? 3600,
    retryMaxRetries: crawler.retry?.maxRetries ?? 3,
    keepVersions: crawler.snapshot?.keepVersionsPerUrl ?? 3,
    maxAgeDays: crawler.snapshot?.maxAgeDays ?? 180,
    browserEnabled: !!crawler.browserConfig?.urlPatterns?.length,
    browserUrlPatterns: crawler.browserConfig?.urlPatterns?.length ? crawler.browserConfig.urlPatterns : [''],
  };

  const handleSave = useCallback(async () => {
    if (!crawler.id) return;
    const v = await form.validateFields().catch(() => null);
    if (!v) return;
    const clean = (arr: string[]) => (arr || []).map((s: string) => s.trim()).filter(Boolean);
    const startUrls = clean(v.startUrls);
    if (!startUrls.length) {
      message.error('至少填写一个起始 URL');
      return;
    }

    const body: Record<string, unknown> = {
      name: crawler.name,
      startUrls,
      allowedDomains: clean(v.allowedDomains),
      respectRobots: v.respectRobots,
      perHostDelayMs: v.perHostDelayMs,
      maxConcurrency: v.maxConcurrency,
      maxPagesPerRun: v.maxPagesPerRun,
      refreshIntervalDays: v.refreshIntervalDays,
      timeoutSec: v.timeoutSec,
      retry: { maxRetries: v.retryMaxRetries, statusCodes: [429, 500, 502, 503] },
      snapshot: { keepVersionsPerUrl: v.keepVersions, maxAgeDays: v.maxAgeDays, storeHeaders: true },
      // 浏览器渲染：开关 + 正则列表（关闭/空列表 → null，与后端 parseSiteConfig 语义一致）
      browserConfig:
        v.browserEnabled && clean(v.browserUrlPatterns).length
          ? { urlPatterns: clean(v.browserUrlPatterns) }
          : null,
    };
    setSaving(true);
    try {
      await apiFetch(api.crawler(crawler.id), {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      message.success('站点配置已保存');
      setDirty(false);
      onSaved?.();
    } catch { /* apiFetch 已统一提示 */ } finally {
      setSaving(false);
    }
  }, [crawler.id, crawler.name, form, message, onSaved]);

  return (
    <div className="overflow-auto p-6">
      <Form form={form} layout="vertical" initialValues={initial} style={{ maxWidth: 760 }} onValuesChange={() => setDirty(true)}>
        <Card
          size="small"
          title={<Space><Tag color="geekblue">整站采集</Tag>站点配置</Space>}
          style={{ marginBottom: 16 }}
        >
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            从起始 URL 出发遍历目标站点，保存完整 HTML 快照。采集与解析分离：本页只配置抓取，
            解析任务与菜单分类规则在「解析」tab 配置。
          </Text>
          <Row gutter={16}>
            <Col span={24}>
              <Form.List name="startUrls">
                {(fields, { add, remove }) => (
                  <>
                    <Form.Item label="起始 URL" required style={{ marginBottom: 8 }}>
                      {fields.map((f, idx) => (
                        <Space key={f.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                          <Form.Item name={f.name} noStyle rules={[{ required: true, message: '必填' }]}>
                            <Input placeholder="https://example.com/" style={{ width: 560 }} />
                          </Form.Item>
                          {idx === 0 ? (
                            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} />
                          ) : (
                            <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(f.name)} />
                          )}
                        </Space>
                      ))}
                    </Form.Item>
                  </>
                )}
              </Form.List>
            </Col>
            <Col span={24}>
              <Form.List name="allowedDomains">
                {(fields, { add, remove }) => (
                  <>
                    <Form.Item label="域名白名单" tooltip="为空时默认继承起始 URL 域名" style={{ marginBottom: 8 }}>
                      {fields.map((f, idx) => (
                        <Space key={f.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                          <Form.Item name={f.name} noStyle>
                            <Input placeholder="example.com" style={{ width: 560 }} />
                          </Form.Item>
                          {idx === 0 ? (
                            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} />
                          ) : (
                            <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(f.name)} />
                          )}
                        </Space>
                      ))}
                    </Form.Item>
                  </>
                )}
              </Form.List>
            </Col>
          </Row>
        </Card>

        <Card size="small" title="抓取策略" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="perHostDelayMs" label="每主机请求间隔 (ms)" tooltip="礼貌性限速">
                <InputNumber min={0} max={60000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="maxConcurrency" label="全局并发数">
                <InputNumber min={1} max={50} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="maxPagesPerRun" label="单次运行页面上限">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="refreshIntervalDays" label="增量重抓周期 (天)">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="timeoutSec" label="运行超时 (秒)">
                <InputNumber min={60} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="retryMaxRetries" label="重试次数">
                <InputNumber min={0} max={10} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="respectRobots" label="尊重 robots.txt" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <Card size="small" title="浏览器渲染（SPA）" style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            命中正则的 URL 用 Playwright 渲染后保存 DOM 快照并提取链接（绕过 JS 挑战 / 动态加载），
            其余 URL 保持静态抓取。渲染失败自动降级静态快照。
          </Text>
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item name="browserEnabled" label="启用浏览器渲染" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.List name="browserUrlPatterns">
                {(fields, { add, remove }) => (
                  <>
                    <Form.Item label="URL 正则列表" tooltip="每行一个正则，命中即走浏览器渲染，如 ^/content_" style={{ marginBottom: 8 }}>
                      {fields.map((f, idx) => (
                        <Space key={f.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                          <Form.Item
                            name={f.name}
                            noStyle
                            rules={[{
                              validator: (_, v) => {
                                if (!v) return Promise.resolve();
                                try { new RegExp(v); return Promise.resolve(); } catch { return Promise.reject(new Error('非法正则')); }
                              },
                            }]}
                          >
                            <Input placeholder="^/content_" style={{ width: 560 }} />
                          </Form.Item>
                          {idx === 0 ? (
                            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} />
                          ) : (
                            <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(f.name)} />
                          )}
                        </Space>
                      ))}
                    </Form.Item>
                  </>
                )}
              </Form.List>
            </Col>
          </Row>
        </Card>

        <Card size="small" title="快照保留策略" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="keepVersions" label="每 URL 保留版本数">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="maxAgeDays" label="保留期限 (天)">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <StorageLifecycleCard crawlerId={crawler.id} />

        <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
          保存站点配置
        </Button>
      </Form>
    </div>
  );
}

/** 存储与生命周期卡片：容量视图（快照/附件占用）+ 手动触发保留策略清理 */
function StorageLifecycleCard({ crawlerId }: { crawlerId: string }) {
  const { message } = App.useApp();
  const [stats, setStats] = useState<SiteStorageStats | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [lastCleanup, setLastCleanup] = useState<{ deletedRows: number; deletedFiles: number; freedBytes: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<SiteStorageStats>(api.govSiteStorageStats(crawlerId));
      setStats(data);
    } catch { /* 非平台站点（无数据）时静默 */ }
  }, [crawlerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCleanup = useCallback(async () => {
    setCleaning(true);
    try {
      const data = await apiFetch<{ deletedRows: number; deletedFiles: number; freedBytes: number }>(
        api.govSiteCleanup(crawlerId),
        { method: 'POST' },
      );
      setLastCleanup(data);
      message.success(`清理完成：删除快照 ${data.deletedRows} 条（${data.deletedFiles} 文件），释放 ${fmtBytes(data.freedBytes)}`);
      void load();
    } catch { /* apiFetch 已统一提示 */ } finally {
      setCleaning(false);
    }
  }, [crawlerId, load, message]);

  return (
    <Card
      size="small"
      title="存储与生命周期"
      style={{ marginBottom: 16 }}
      extra={
        <Button size="small" icon={<ClearOutlined />} loading={cleaning} onClick={handleCleanup}>
          立即清理
        </Button>
      }
    >
      {stats ? (
        <Row gutter={16}>
          <Col span={8}>
            <div className="text-xs text-gray-400">页面快照</div>
            <div>{stats.snapshots.count} 个 · {fmtBytes(stats.snapshots.sizeBytes)}</div>
          </Col>
          <Col span={8}>
            <div className="text-xs text-gray-400">附件归档</div>
            <div>
              {stats.attachments.count} 个 · {fmtBytes(stats.attachments.doneBytes)}
              {stats.attachments.pending > 0 && <Tag className="ml-1" color="processing">待 {stats.attachments.pending}</Tag>}
              {stats.attachments.failed > 0 && <Tag className="ml-1" color="error">败 {stats.attachments.failed}</Tag>}
            </div>
          </Col>
          <Col span={8}>
            <div className="text-xs text-gray-400">保留策略</div>
            <div>每 URL 保留 {stats.policy.keepVersionsPerUrl} 版 · 最长 {stats.policy.maxAgeDays} 天</div>
          </Col>
        </Row>
      ) : (
        <Text type="secondary" style={{ fontSize: 12 }}>加载中…</Text>
      )}
      {lastCleanup && (
        <div className="mt-2">
          <Text type="secondary" style={{ fontSize: 12 }}>
            上次清理：删除 {lastCleanup.deletedRows} 条快照（{lastCleanup.deletedFiles} 文件），释放 {fmtBytes(lastCleanup.freedBytes)}
          </Text>
        </div>
      )}
    </Card>
  );
}
