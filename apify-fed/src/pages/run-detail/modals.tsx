'use client';

import { Modal, Checkbox, Input, Select, Button, Tabs as AntTabs, Typography, Flex, Alert, App } from 'antd';
import { useState, useEffect, useMemo } from 'react';

import { C } from './icons';
import { ModalLabel, ModalSection, CodeBlock, CodeBlockCopy, CodeEl } from './styles';

const { Text, Link } = Typography;

// ==================== Export Modal ====================

interface ExportModalProps {
  datasetId: string
  onClose: () => void
}

export function ExportModalContent({ datasetId, onClose }: ExportModalProps) {
  const [format, setFormat] = useState('csv');
  const [scope, setScope] = useState<'all' | 'page'>('all');
  const [limit] = useState(1000);
  const [fields, setFields] = useState<string[]>([]);
  const [previewFields, setPreviewFields] = useState<string[]>([]);

  // 拉取一份数据用于预选字段
  useEffect(() => {
    if (!datasetId) return;
    fetch(`/api/datasets/${datasetId}/items?offset=0&limit=1`)
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0 && j.data?.items?.[0]) {
          const ks = Object.keys(j.data.items[0].data || {});
          setPreviewFields(ks);
          setFields(ks); // 默认全选
        }
      })
      .catch(() => {});
  }, [datasetId]);

  const downloadUrl = useMemo(() => {
    if (!datasetId) return '';
    const params = new URLSearchParams({ format });
    if (fields.length > 0 && fields.length < previewFields.length) params.set('fields', fields.join(','));
    if (scope === 'page') {
      params.set('offset', '0');
      params.set('limit', String(limit));
    } else {
      params.set('limit', '10000');
    }
    return `/api/datasets/${datasetId}/export?${params.toString()}`;
  }, [datasetId, format, scope, limit, fields, previewFields.length]);

  return (
    <Modal
      title="Export dataset"
      open
      onCancel={onClose}
      width={680}
      footer={
        <Flex justify="space-between" align="center">
          <Link href={downloadUrl} download>预览文件</Link>
          <Flex gap={8}>
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" href={downloadUrl} download>下载</Button>
          </Flex>
        </Flex>
      }
    >
      <ModalSection>
        <ModalLabel>格式</ModalLabel>
        <Select
          value={format}
          onChange={setFormat}
          style={{ width: '100%' }}
          options={[
            { value: 'json', label: 'JSON (.json) — Pretty-printed array' },
            { value: 'jsonl', label: 'JSON Lines (.jsonl) — One item per line' },
            { value: 'csv', label: 'CSV (.csv) — Excel 兼容' },
            { value: 'html', label: 'HTML (.html) — 浏览器可打开' },
            { value: 'xml', label: 'XML (.xml)' },
            { value: 'xlsx', label: 'Excel XML (.xlsx) — Excel 可打开' },
          ]}
        />
      </ModalSection>
      <ModalSection>
        <ModalLabel>范围</ModalLabel>
        <Select
          value={scope}
          onChange={(v) => setScope(v)}
          style={{ width: '100%' }}
          options={[
            { value: 'all', label: 'All items (up to 10,000)' },
            { value: 'page', label: `First ${limit} items` },
          ]}
        />
      </ModalSection>
      {previewFields.length > 0 && (
        <ModalSection>
          <ModalLabel>Fields ({fields.length}/{previewFields.length} selected)</ModalLabel>
          <div style={{ maxHeight: 200, overflowY: 'auto', border: `1px solid ${C.border}`, borderRadius: 6, padding: 8 }}>
            <Checkbox.Group value={fields} onChange={(v) => setFields(v as string[])} style={{ width: '100%' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 4 }}>
                {previewFields.map(f => (
                  <Checkbox key={f} value={f}>{f}</Checkbox>
                ))}
              </div>
            </Checkbox.Group>
          </div>
        </ModalSection>
      )}
    </Modal>
  );
}

// ==================== API Modal ====================

interface ApiModalProps {
  run: { id: string; actorId: string; input: Record<string, unknown> } | null
  onClose: () => void
}

export function ApiModalContent({ run, onClose }: ApiModalProps) {
  const [token, setToken] = useState<string>('');
  const [tabKey, setTabKey] = useState('curl');

  // 拉取 API token
  useEffect(() => {
    fetch('/api/tokens')
      .then(r => r.json())
      .then(j => {
        if (j.error_code === 0 && j.data?.items?.[0]) {
          setToken(j.data.items[0].token || 'YOUR_API_TOKEN');
        } else {
          setToken('YOUR_API_TOKEN');
        }
      })
      .catch(() => setToken('YOUR_API_TOKEN'));
  }, []);

  if (!run) return null;
  const inputStr = JSON.stringify(run.input ?? {});

  const samples: Record<string, string> = {
    curl: `# Get run details
curl -X GET "https://api.apify.com/v2/actor-runs/${run.id}?token=${token || 'YOUR_API_TOKEN'}"

# Get run log
curl -X GET "https://api.apify.com/v2/actor-runs/${run.id}/log?token=${token || 'YOUR_API_TOKEN'}"

# Re-run with same input
curl -X POST "https://api.apify.com/v2/acts/${run.actorId}/runs?token=${token || 'YOUR_API_TOKEN'}" \\
  -H "Content-Type: application/json" \\
  -d '${inputStr.replace(/'/g, "\\'")}'`,
    js: `// Get run details
const response = await fetch(
  \`https://api.apify.com/v2/actor-runs/${run.id}?token=${token || 'YOUR_API_TOKEN'}\`
);
const data = await response.json();
// console.log(data);

// Get dataset items
const items = await fetch(
  \`https://api.apify.com/v2/datasets/\${data.data.defaultDatasetId}/items?token=${token || 'YOUR_API_TOKEN'}\`
);
const list = await items.json();
// console.log(list);`,
    python: `# pip install apify-client
from apify_client import ApifyClient

apify = ApifyClient(token="${token || 'YOUR_API_TOKEN'}")

# Get run details
run = apify.run("${run.id}").get()
print(run)

# Get dataset items
dataset_items = apify.dataset(run["defaultDatasetId"]).list_items().items
for item in dataset_items:
    print(item)`,
  };

  const copyText = (txt: string) => {
    navigator.clipboard?.writeText(txt);
    // 静态组件中无 message，使用全局事件
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('apify-copy', { detail: '已复制' }));
    }
  };

  return (
    <Modal
      title="API access"
      open
      onCancel={onClose}
      width={760}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <ModalSection>
        <ModalLabel>API 令牌</ModalLabel>
        <Input.Password value={token} onChange={(e) => setToken(e.target.value)} placeholder="YOUR_API_TOKEN" />
      </ModalSection>
      <ModalSection>
        <AntTabs activeKey={tabKey} onChange={setTabKey} items={[
          { key: 'curl', label: 'cURL' },
          { key: 'js', label: 'JavaScript' },
          { key: 'python', label: 'Python' },
        ]} />
        <CodeBlock>
          <CodeBlockCopy onClick={() => copyText(samples[tabKey])}>Copy</CodeBlockCopy>
          <code>{samples[tabKey]}</code>
        </CodeBlock>
      </ModalSection>
    </Modal>
  );
}

// ==================== Integrate Modal ====================

interface IntegrateModalProps {
  actorId?: string
  onClose: () => void
  onNavigate?: (path: string) => void
}

export function IntegrateModalContent({ actorId, onClose, onNavigate }: IntegrateModalProps) {
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>(['actor_run_succeeded']);
  const [method, setMethod] = useState('POST');
  const [payload, setPayload] = useState('{\n  "actorId": "{{actorId}}",\n  "runId": "{{runId}}",\n  "status": "{{status}}"\n}');
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const { message } = App.useApp();

  const save = async () => {
    if (!url || !actorId) {
      message.error('请填写 URL 并确保当前为 Actor 运行详情');
      return;
    }
    setSaving(true);
    try {
      const r = await fetch('/api/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorId,
          url,
          event: events[0],
          method,
          payloadTemplate: payload,
          enabled: true,
        }),
      });
      const j = await r.json();
      if (j.error_code === 0) {
        message.success('Webhook 已保存');
        setSavedId(j.data?.id);
      } else {
        message.error(j.msg || '保存失败');
      }
    } catch {
      message.error('请求失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Add webhook integration"
      open
      onCancel={onClose}
      width={640}
      footer={
        savedId ? (
          <Button type="primary" onClick={onClose}>Done</Button>
        ) : (
          <Flex justify="flex-end" gap={8}>
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" onClick={save} loading={saving}>
              {saving ? 'Saving...' : 'Save webhook'}
            </Button>
          </Flex>
        )
      }
    >
      {savedId ? (
        <div>
          <Alert
            type="success"
            message={<>✓ Webhook 已创建 — ID: <CodeEl>{savedId}</CodeEl></>}
            showIcon
            style={{ marginBottom: 12 }}
          />
          <Text type="secondary" style={{ fontSize: '1.3rem' }}>
            当 Actor 运行完成时，平台会向 <CodeEl>{url}</CodeEl> 发送 {events[0]} 事件。
            可在 <Link onClick={() => onNavigate?.('/apify/actors/integrations')}>Integrations 列表</Link> 中查看。
          </Text>
        </div>
      ) : (
        <>
          <ModalSection>
            <ModalLabel>URL</ModalLabel>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-server.com/webhook" />
          </ModalSection>
          <ModalSection>
            <ModalLabel>事件</ModalLabel>
            <Checkbox.Group value={events} onChange={(v) => setEvents(v as string[])}>
              <Flex vertical gap={4}>
                <Checkbox value="actor_run_succeeded">运行成功</Checkbox>
                <Checkbox value="actor_run_failed">运行失败</Checkbox>
                <Checkbox value="actor_run_aborted">运行中止</Checkbox>
                <Checkbox value="actor_run_started">开始运行</Checkbox>
              </Flex>
            </Checkbox.Group>
          </ModalSection>
          <ModalSection>
            <ModalLabel>方法</ModalLabel>
            <Select
              value={method}
              onChange={setMethod}
              style={{ width: 200 }}
              options={['GET', 'POST', 'PUT'].map(v => ({ value: v, label: v }))}
            />
          </ModalSection>
          <ModalSection>
            <ModalLabel>Payload template (支持 {'{{actorId}}'}, {'{{runId}}'}, {'{{status}}'} 占位符)</ModalLabel>
            <Input.TextArea value={payload} onChange={(e) => setPayload(e.target.value)} rows={5} style={{ fontFamily: "'IBM Plex Mono',monospace" }} />
          </ModalSection>
        </>
      )}
    </Modal>
  );
}
