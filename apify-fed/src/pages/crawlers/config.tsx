'use client';

/**
 * 爬虫配置页（整站采集独立实体）
 *
 * 数据源：crawler 对象；保存走 PUT /v2/crawlers/:id（原 SiteConfigPanel 迁移）。
 */

import { App, Button, Card, Col, Empty, Form, Input, InputNumber, Row, Select, Space, Spin, Switch, Tag, Typography } from 'antd';
import { PlusOutlined, MinusCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useState } from 'react';
import { useBlocker, useParams } from 'react-router';
import { apiFetch } from '@/lib/api-client';
import type { Crawler, ParseTask } from '@/types';
import ParseTasksEditor from './ParseTasksEditor';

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
        const data = await apiFetch<Crawler>(`/v2/crawlers/${crawlerId}`);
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

  // 解析任务（多规则集）：新配置存 parseTasks；存量 crawler 只有 parseRules 时合成 default 任务
  const [parseTasks, setParseTasks] = useState<ParseTask[]>(() =>
    crawler.parseTasks?.length
      ? crawler.parseTasks
      : crawler.parseRules?.length
        ? [{ id: 'default', name: '默认解析', enabled: true, rules: crawler.parseRules }]
        : [],
  );
  const [parseTaskErrors, setParseTaskErrors] = useState<string[]>([]);

  // categoryRules：JSON 文本编辑（菜单分类规则，URL 栏目码 → 分类名）
  const [categoryRulesText, setCategoryRulesText] = useState(() =>
    crawler.categoryRules?.length ? JSON.stringify(crawler.categoryRules, null, 2) : '',
  );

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
    if (parseTaskErrors.length) {
      message.error('解析任务规则 JSON 有误，请修正后再保存');
      return;
    }

    // categoryRules JSON 解析（可选：留空 = 无分类规则，所有页面归未分类）
    let categoryRules: unknown[] = [];
    if (categoryRulesText.trim()) {
      try {
        const parsed = JSON.parse(categoryRulesText);
        if (!Array.isArray(parsed)) {
          message.error('categoryRules 必须是 JSON 数组');
          return;
        }
        categoryRules = parsed;
      } catch {
        message.error('categoryRules JSON 格式错误');
        return;
      }
    }

    // parseRules 兼容镜像：default 任务的规则（后端合并规则同样处理）
    const defaultTask = parseTasks.find((t) => t.id === 'default');
    const parseRules: unknown[] = defaultTask?.rules ?? [];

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
      // 显式写入（空数组 = 清空任务，不能省略字段否则后端保留旧值）
      parseTasks,
      parseRules,
      categoryRules,
    };
    setSaving(true);
    try {
      await apiFetch(`/v2/crawlers/${crawler.id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      message.success('站点配置已保存');
      setDirty(false);
      onSaved?.();
    } catch { /* apiFetch 已统一提示 */ } finally {
      setSaving(false);
    }
  }, [crawler.id, crawler.name, form, message, onSaved, parseTasks, parseTaskErrors]);

  return (
    <div className="overflow-auto p-6">
      <Form form={form} layout="vertical" initialValues={initial} style={{ maxWidth: 760 }} onValuesChange={() => setDirty(true)}>
        <Card
          size="small"
          title={<Space><Tag color="geekblue">整站采集</Tag>站点配置</Space>}
          style={{ marginBottom: 16 }}
        >
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            从起始 URL 出发遍历目标站点，保存完整 HTML 快照。采集与解析分离：本配置只控制抓取。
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

        <Card size="small" title="解析任务 (parseTasks)" style={{ marginBottom: 16 }}>
          <ParseTasksEditor
            tasks={parseTasks}
            onChange={(tasks, errors) => {
              setParseTasks(tasks);
              setParseTaskErrors(errors);
              setDirty(true);
            }}
          />
        </Card>

        <Card size="small" title="菜单分类规则 (categoryRules)" style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
            从 URL 中精确推导页面所属菜单分类（建站系统栏目码内嵌在路径中）。每条规则含
            <Tag>urlPattern</Tag>（正则，限定 URL 范围）与 <Tag>codeMap</Tag>（栏目码 → 分类名，
            码呈父子前缀：6 位大类 → 9 位二级 → 12 位三级）。快照页按此构建分类树，解析数据自动带
            category 字段；留空则全部归「未分类」。
          </Text>
          <Input.TextArea
            rows={10}
            value={categoryRulesText}
            onChange={(e) => { setCategoryRulesText(e.target.value); setDirty(true); }}
            placeholder={JSON.stringify([
              {
                name: '交易信息',
                urlPattern: 'jyxx',
                codeMap: {
                  '003001': '工程建设',
                  '003001001': '招标公告',
                  '003001006': '招标计划',
                  '003001006001': '房屋市政',
                },
              },
            ], null, 2)}
            style={{ fontFamily: 'monospace', fontSize: 12 }}
          />
        </Card>

        <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
          保存站点配置
        </Button>
      </Form>
    </div>
  );
}
