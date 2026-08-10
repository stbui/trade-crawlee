'use client';

/**
 * 解析任务编辑器（多解析规则集共享组件）— 列表页面 + 抽屉 CRUD
 *
 * 解析任务是一个列表：一行一个任务，行内「编辑」打开抽屉配置名称/过滤/多条规则。
 * - 新增：POST /v2/crawlers/{id}/parse-tasks（服务端生成 id）
 * - 保存：PUT /v2/crawlers/{id}/parse-tasks/{taskId}（抽屉「保存任务」/ 行内启用开关即时保存）
 * - 删除：DELETE /v2/crawlers/{id}/parse-tasks/{taskId}（default 任务受保护）
 * - 单独解析：POST /v2/crawlers/{id}/parse-tasks/{taskId}/run
 */

import { App, Button, Col, Drawer, Input, Row, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DeleteOutlined, EditOutlined, PlayCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Dataset, ParseTask } from '@/types';
import { api } from '@/utils/resource';
import { useDeleteConfirm } from '@/hooks/use-delete-confirm';
import RulesEditor from './RulesEditor';

const { Text } = Typography;

/** 单任务解析状态计数（与后端 stats.snapshots.parseTasks[taskId] 对齐） */
export interface ParseCounts {
  pending: number;
  done: number;
  failed: number;
  skipped: number;
}

interface Props {
  tasks: ParseTask[];
  crawlerId: string;
  /** 各任务解析状态计数（stats.snapshots.parseTasks；缺失 = 显示 0） */
  countsByTask?: Record<string, ParseCounts>;
  /** dataset name → 数据集（产出列；缺失 = 未生成） */
  datasetsByName?: Record<string, Dataset>;
  /** 新增任务（POST，返回服务端生成的完整任务） */
  onAddTask?: (draft: ParseTask) => Promise<ParseTask>;
  /** 保存单个任务（PUT，返回更新后的任务） */
  onSaveTask?: (task: ParseTask) => Promise<ParseTask>;
  /** 单独运行某个解析任务（仅解析，不采集） */
  onRunTask?: (taskId: string) => void;
  /** 任务删除成功后回调（页面刷新补充数据） */
  onTaskDeleted?: () => void;
  /** 运行中任务 id（按钮 loading） */
  runningTaskId?: string | null;
  /** 保存中任务 id（按钮 loading） */
  savingTaskId?: string | null;
}

/** 与服务端 validateParseTasks 对齐的本地校验（任务级从宽、规则级从严） */
const validateTask = (t: ParseTask): string | null => {
  if (!t.name?.trim()) return '任务名称必填';
  const rules = (t.rules as any[]) || [];
  // 兜底规则（URL 正则留空）必须放最后——后端 matchRule 只取第一个兜底，其后规则全部失效
  const firstFallback = rules.findIndex((r) => r && !r.urlPattern);
  if (firstFallback !== -1 && firstFallback !== rules.length - 1) {
    return `第 ${firstFallback + 1} 条是兜底规则（URL 正则留空），必须放在最后`;
  }
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r || typeof r !== 'object') continue;
    if (r.urlPattern) {
      try {
        new RegExp(r.urlPattern);
      } catch {
        return `第 ${i + 1} 条规则的 URL 正则非法`;
      }
    }
    if (r.type === 'fields') {
      const fields = (r.fields as any[]) || [];
      if (!fields.length) return `第 ${i + 1} 条规则（内容解析）至少需要一个字段`;
      const names = new Set<string>();
      for (const f of fields) {
        if (!f?.name?.trim()) return `第 ${i + 1} 条规则存在未命名字段`;
        if (names.has(f.name.trim())) return `第 ${i + 1} 条规则字段名重复：「${f.name}」`;
        names.add(f.name.trim());
        if (!f.selector?.trim()) return `第 ${i + 1} 条规则字段「${f.name}」缺少选择器`;
      }
    }
    if (r.type === 'list' && !r.itemLinkSelector) {
      return `第 ${i + 1} 条规则（链接筛选）需要链接选择器`;
    }
  }
  return null;
};

/** 深拷贝任务（抽屉草稿独立编辑，避免直接改列表） */
const cloneTask = (t: ParseTask): ParseTask => ({
  ...t,
  rules: ((t.rules as any[]) || []).map((r) => ({ ...r, fields: (r.fields || []).map((f: any) => ({ ...f })) })),
});

export default function ParseTasksEditor({
  tasks,
  crawlerId,
  countsByTask,
  datasetsByName,
  onAddTask,
  onSaveTask,
  onRunTask,
  onTaskDeleted,
  runningTaskId,
  savingTaskId,
}: Props) {
  const { message } = App.useApp();
  const { confirmDelete } = useDeleteConfirm();
  const navigate = useNavigate();
  const [items, setItems] = useState<ParseTask[]>(() => [...tasks]);
  // 抽屉编辑草稿：id 为空 = 新增
  const [draft, setDraft] = useState<ParseTask | null>(null);
  const [adding, setAdding] = useState(false);

  const openAdd = () => {
    setDraft({ id: '', name: `解析任务 ${items.length + 1}`, enabled: true, rules: [] });
  };

  const openEdit = (t: ParseTask) => {
    setDraft(cloneTask(t));
  };

  const handleDrawerSave = async () => {
    if (!draft) return;
    const error = validateTask(draft);
    if (error) {
      message.error(error);
      return;
    }
    if (draft.id) {
      try {
        const saved = await onSaveTask?.(draft);
        if (saved) setItems((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
        setDraft(null);
      } catch {
        // 页面已统一提示
      }
    } else {
      setAdding(true);
      try {
        const created = await onAddTask?.(draft);
        if (created) setItems((prev) => [...prev, created]);
        setDraft(null);
      } catch {
        // 页面已统一提示
      } finally {
        setAdding(false);
      }
    }
  };

  // 行内启用开关：即时保存（乐观更新，失败回滚）
  const handleToggleEnabled = async (t: ParseTask, enabled: boolean) => {
    if (!onSaveTask) {
      setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, enabled } : x)));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, enabled } : x)));
    try {
      const saved = await onSaveTask({ ...t, enabled });
      setItems((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
    } catch {
      setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, enabled: t.enabled } : x)));
    }
  };

  const handleDelete = (t: ParseTask) => {
    confirmDelete({
      subject: '解析任务',
      name: t.name || t.id,
      apiUrl: api.crawlerParseTask(crawlerId, t.id),
      content: `「${t.name || t.id}」删除后其 dataset 与解析状态保留，可重新创建同名任务续用。`,
      onDone: () => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
        onTaskDeleted?.();
      },
    });
  };

  const columns: ColumnsType<ParseTask> = [
    {
      title: '任务',
      dataIndex: 'name',
    },
    {
      title: '启用',
      dataIndex: 'enabled',
      width: 64,
      render: (_, t) => (
        <Switch
          size="small"
          checked={t.enabled !== false}
          loading={savingTaskId === t.id}
          onChange={(v) => handleToggleEnabled(t, v)}
        />
      ),
    },
    {
      title: 'URL 过滤',
      dataIndex: 'urlPattern',
      width: 120,
      render: (v: string) => v || <Text type="secondary">全部</Text>,
    },
    {
      title: '分类过滤',
      dataIndex: 'categoryPatterns',
      width: 190,
      render: (v: string[]) =>
        v?.length
          ? v.map((c) => <Tag key={c} style={{ marginRight: 4 }}>{c}</Tag>)
          : <Text type="secondary">—</Text>,
    },
    {
      title: '解析状态',
      width: 300,
      render: (_, t) => {
        const c: ParseCounts = countsByTask?.[t.id] ?? { pending: 0, done: 0, failed: 0, skipped: 0 };
        const go = (s: string) =>
          navigate(`/apify/crawlers/${crawlerId}/snapshots?parseStatus=${s}&taskId=${encodeURIComponent(t.id)}`);
        return (
          <Space size={12}>
            <a onClick={() => go('pending')} style={{ color: '#fa8c16' }}>待解析 {c.pending ?? 0}</a>
            <a onClick={() => go('done')} style={{ color: '#52c41a' }}>完成 {c.done ?? 0}</a>
            <span style={{ color: '#ff4d4f' }}>失败 {c.failed ?? 0}</span>
            <Text type="secondary">跳过 {c.skipped ?? 0}</Text>
          </Space>
        );
      },
    },
    {
      title: '规则数',
      dataIndex: 'rules',
      width: 64,
      render: (r: unknown[]) => r?.length || 0,
    },
    {
      title: '产出',
      width: 150,
      render: (_, t) => {
        const ds = datasetsByName?.[t.id === 'default' ? `results-${crawlerId}` : `results-${crawlerId}-${t.id}`];
        if (!ds) return <Text type="secondary">未生成</Text>;
        return (
          <Button type="link" size="small" onClick={() => navigate(`/apify/storage/datasets/${ds.id}`)}>
            {ds.itemCount ?? 0} 条
          </Button>
        );
      },
    },
    {
      title: '操作',
      width: 200,
      render: (_, t) => (
        <Space size={2}>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(t)}>
            编辑
          </Button>
          {onRunTask && (
            <Button
              type="text"
              size="small"
              icon={<PlayCircleOutlined />}
              loading={runningTaskId === t.id}
              disabled={runningTaskId !== null && runningTaskId !== t.id}
              onClick={() => onRunTask(t.id)}
            >
              单独解析
            </Button>
          )}
          <Button
            type="text"
            danger
            size="small"
            icon={<DeleteOutlined />}
            disabled={t.id === 'default'}
            onClick={() => handleDelete(t)}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <Text type="secondary">
          每个任务配置多条规则，各自写入独立 dataset（<Tag>results-&lt;crawlerId&gt;</Tag> 为「default」任务，
          其他任务为 <Tag>results-&lt;crawlerId&gt;-&lt;taskId&gt;</Tag>）。解析在快照页按任务手动触发。
        </Text>
        <Button type="primary" icon={<PlusOutlined />} onClick={openAdd}>
          新增解析任务
        </Button>
      </div>

      <Table<ParseTask>
        rowKey="id"
        size="small"
        dataSource={items}
        columns={columns}
        pagination={false}
        locale={{ emptyText: '暂无解析任务 —— 快照只落库不抽取数据，点击右上角「新增解析任务」创建。' }}
      />

      <Drawer
        title={draft?.id ? `编辑任务：${draft.name || draft.id}` : '新增解析任务'}
        open={!!draft}
        onClose={() => setDraft(null)}
        width={720}
        destroyOnHidden
        footer={
          <Space style={{ float: 'right' }}>
            <Button onClick={() => setDraft(null)}>取消</Button>
            <Button
              type="primary"
              loading={adding || (draft?.id != null && savingTaskId === draft.id)}
              onClick={handleDrawerSave}
            >
              保存任务
            </Button>
          </Space>
        }
      >
        {draft && (
          <div className="mt-2">
            <Row gutter={12}>
              <Col span={8}>
                <Text type="secondary" style={{ fontSize: 12 }}>任务名称（必填）</Text>
                <Input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="如：通知公告"
                />
              </Col>
              <Col span={8}>
                <Text type="secondary" style={{ fontSize: 12 }}>URL 正则过滤（可选）</Text>
                <Input
                  value={draft.urlPattern ?? ''}
                  onChange={(e) => setDraft({ ...draft, urlPattern: e.target.value || undefined })}
                  placeholder="detail"
                />
              </Col>
              <Col span={8}>
                <Text type="secondary" style={{ fontSize: 12 }}>菜单分类前缀过滤（可选）</Text>
                <Select
                  mode="tags"
                  value={draft.categoryPatterns ?? []}
                  onChange={(v: string[]) => setDraft({ ...draft, categoryPatterns: v })}
                  placeholder="如：工程建设/招标公告"
                  style={{ width: '100%' }}
                />
              </Col>
              <Col span={24} style={{ marginTop: 12 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>描述（可选）</Text>
                <Input
                  value={draft.description ?? ''}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value || undefined })}
                  placeholder="该场景需要的数据说明"
                />
              </Col>
            </Row>
            <div style={{ marginTop: 16 }}>
              <RulesEditor
                rules={(draft.rules as any[]) || []}
                onChange={(nextRules) => setDraft({ ...draft, rules: nextRules })}
              />
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
