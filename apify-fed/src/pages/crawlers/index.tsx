'use client';

/**
 * CrawlersListPage — 爬虫列表页（整站采集独立实体）
 */

import { App, Button, Card, Empty, Input, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined, GlobalOutlined, SearchOutlined, EditOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Page, getStatusConf } from '@/components';
import { apiFetch } from '@/lib/api-client';
import { api } from "@/utils/resource";
import { fmtDateTime } from '@/utils/format';
import type { Crawler } from '@/types';

const { Text } = Typography;

export default function CrawlersListPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [crawlers, setCrawlers] = useState<Crawler[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState('');
  // 行内编辑（名称/描述）：editing 标记行+字段，editValue 为草稿值
  const [editing, setEditing] = useState<{ id: string; field: 'name' | 'description' } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  // 取消标记：Esc 取消后若 Input 卸载触发 onBlur，阻止误提交
  const cancelRef = useRef(false);

  const load = useCallback(async (kw?: string) => {
    setLoading(true);
    try {
      const data = await apiFetch<{ items: Crawler[] }>(`${api.crawlers}${kw ? `?search=${encodeURIComponent(kw)}` : ''}`);
      setCrawlers(data.items || []);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (c: Crawler) => {
    try {
      await apiFetch(api.crawler(c.id), { method: 'DELETE' });
      message.success('已删除');
      load();
    } catch { /* apiFetch 已统一提示 */ }
  };

  /* ---- 行内编辑（名称/描述） ---- */

  const startEdit = (c: Crawler, field: 'name' | 'description') => {
    cancelRef.current = false;
    setEditing({ id: c.id, field });
    setEditValue(field === 'name' ? c.name || '' : c.description || '');
  };

  const cancelEdit = () => {
    cancelRef.current = true;
    setEditing(null);
    setEditValue('');
  };

  const commitEdit = async (c: Crawler, field: 'name' | 'description') => {
    // 取消标记（Esc）或当前不在该行该字段编辑态时直接返回，防 blur/Enter 竞态重复提交
    if (cancelRef.current || !editing || editing.id !== c.id || editing.field !== field) return;
    const value = editValue.trim();
    if (field === 'name' && !value) {
      message.warning('名称不能为空');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(api.crawler(c.id), {
        method: 'PUT',
        body: JSON.stringify({ [field]: value }),
      });
      message.success('已保存');
      setCrawlers((prev) => prev.map((item) => (item.id === c.id ? { ...item, [field]: value } : item)));
      setEditing(null);
      setEditValue('');
    } catch {
      // apiFetch 已统一提示，保留编辑态供重试
    } finally {
      setSaving(false);
    }
  };

  /** 名称/描述共用的行内编辑单元格（非编辑态显示值 + 编辑图标，编辑态 Input） */
  const renderEditableCell = (c: Crawler, field: 'name' | 'description') => {
    const isEditing = editing?.id === c.id && editing?.field === field;
    const display = field === 'name' ? c.name : c.description;
    if (isEditing) {
      return (
        <Input
          size="small"
          autoFocus
          value={editValue}
          placeholder={field === 'name' ? '名称' : '描述'}
          onChange={(e) => setEditValue(e.target.value)}
          onPressEnter={() => void commitEdit(c, field)}
          onBlur={() => void commitEdit(c, field)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              cancelEdit();
            }
          }}
        />
      );
    }
    return (
      <Space size={6}>
        {field === 'name' ? (
          <a onClick={() => navigate(`/apify/crawlers/${c.id}/config`)} style={{ fontWeight: 500 }}>
            <GlobalOutlined style={{ marginRight: 6 }} />
            {display}
          </a>
        ) : (
          <span className="whitespace-nowrap overflow-hidden text-ellipsis max-w-[420px]">{display || '—'}</span>
        )}
        <EditOutlined
          className="cursor-pointer opacity-40 hover:opacity-100"
          title={`修改${field === 'name' ? '名称' : '描述'}`}
          onClick={() => startEdit(c, field)}
        />
      </Space>
    );
  };

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (_: string, r: Crawler) => renderEditableCell(r, 'name'),
    },
    { title: '描述', dataIndex: 'description', ellipsis: true, render: (_: string, r: Crawler) => renderEditableCell(r, 'description') },
    {
      title: '起始 URL',
      dataIndex: 'startUrls',
      ellipsis: true,
      render: (u: string[]) => <Text ellipsis style={{ maxWidth: 320 }}>{u?.join('、') || '—'}</Text>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (s: string) => <Tag color={s === 'active' ? 'green' : 'default'}>{s}</Tag>,
    },
    { title: '运行次数', dataIndex: 'totalRuns', width: 90 },
    {
      title: '最近运行',
      dataIndex: 'lastRunAt',
      width: 170,
      render: (t: string, r: Crawler) =>
        t ? (
          <>
            <Tag color={getStatusConf(r.lastRunStatus).status}>{getStatusConf(r.lastRunStatus).label}</Tag>
            {fmtDateTime(t)}
          </>
        ) : '—',
    },
    {
      title: '操作',
      width: 180,
      render: (_: unknown, r: Crawler) => (
        <Space size={4}>
          <Button size="small" type="link" onClick={() => navigate(`/apify/crawlers/${r.id}/config`)}>
            配置
          </Button>
          <Button size="small" type="link" onClick={() => navigate(`/apify/crawlers/${r.id}/parse-tasks`)}>
            解析任务
          </Button>
          <Button size="small" type="link" onClick={() => navigate(`/apify/crawlers/${r.id}/runs`)}>
            运行记录
          </Button>
          <Popconfirm
            title="删除爬虫"
            description={`将删除「${r.name}」及其全部快照与 URL 队列（运行记录保留），确定？`}
            okText="删除"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(r)}
          >
            <Button size="small" type="link" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Page
      title="爬虫"
      description="整站采集：从起始 URL 出发遍历目标站点、保存 HTML 快照、按 parseRules 离线抽取结构化数据"
      actions={(
        <Space>
          <Input.Search
            placeholder="搜索名称 / 描述"
            allowClear
            prefix={<SearchOutlined />}
            className="w-[220px]"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onSearch={(v) => load(v.trim() || undefined)}
          />
          <Button icon={<ReloadOutlined />} onClick={() => load(search.trim() || undefined)}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/apify/crawlers/new')}>
            新建爬虫
          </Button>
        </Space>
      )}
    >
      <Card size="small">
        {loadFailed ? (
          <Empty description="加载失败" style={{ padding: 60 }}>
            <Button type="primary" onClick={() => load(search.trim() || undefined)}>重试</Button>
          </Empty>
        ) : crawlers.length === 0 && !loading ? (
          <Empty description="暂无爬虫，点击右上角「新建爬虫」开始整站采集" style={{ padding: 60 }} />
        ) : (
          <Table<Crawler>
            rowKey="id"
            size="small"
            loading={loading}
            columns={columns}
            dataSource={crawlers}
            pagination={false}
          />
        )}
      </Card>
    </Page>
  );
}
