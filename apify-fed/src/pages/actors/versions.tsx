'use client';

/**
 * Actor 版本管理 — 版本列表 + 回滚 + 差异对比
 */

import { App, Button, Modal, Tooltip } from 'antd';
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { ContentContainer, EmptyState } from '@/components';
import { cn } from '@/components/lib/cn';
import { authHeaders } from '@/lib/api-client';

interface Version {
  id: string;
  version: number;
  change_note: string;
  created_at: string;
  input_schema: string;
  run_config: string;
  source_code: string;
}

type DiffEntry = { key: string; type: 'add' | 'remove' | 'change' | 'same'; old?: string; new?: string }

function jsonDiff(prev: string, next: string, prefix = ''): DiffEntry[] {
  const results: DiffEntry[] = [];
  let a: Record<string, unknown> = {}, b: Record<string, unknown> = {};
  try { a = JSON.parse(prev) as Record<string, unknown>; } catch { /* ignore */ }
  try { b = JSON.parse(next) as Record<string, unknown>; } catch { /* ignore */ }

  const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of allKeys) {
    const pk = prefix ? `${prefix}.${k}` : k;
    const va = a[k], vb = b[k];
    if (va === undefined && vb !== undefined) results.push({ key: pk, type: 'add', old: undefined, new: fmtVal(vb) });
    else if (va !== undefined && vb === undefined) results.push({ key: pk, type: 'remove', old: fmtVal(va), new: undefined });
    else if (JSON.stringify(va) !== JSON.stringify(vb)) {
      if (typeof va === 'object' && typeof vb === 'object' && !Array.isArray(va) && !Array.isArray(vb))
        results.push(...jsonDiff(JSON.stringify(va), JSON.stringify(vb), pk));
      else
        results.push({ key: pk, type: 'change', old: fmtVal(va), new: fmtVal(vb) });
    }
  }
  return results;
}

function fmtVal(v: unknown): string {
  if (v === undefined) return '—';
  if (v === null) return 'null';
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 200);
  return String(v).slice(0, 200);
}

export default function VersionsPage() {
  const { actorId } = useParams<{ actorId: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [versions, setVersions] = useState<Version[]>([]);
  const [loading, setLoading] = useState(true);
  const [diffVer, setDiffVer] = useState<number | null>(null);
  const [diffs, setDiffs] = useState<DiffEntry[]>([]);
  const [rollingBack, setRollingBack] = useState(false);

  useEffect(() => {
    if (!actorId) return;
    setLoading(true);
    fetch(`/v2/acts/${actorId}/versions`, { headers: authHeaders() })
      .then(r => r.json())
      .then(j => { if (j && j.data !== undefined) setVersions(j.data?.items || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [actorId]);

  const handleRollback = async (ver: number) => {
    Modal.confirm({
      title: '确认回滚',
      content: `回滚到版本 ${ver} 将覆盖当前所有未保存的配置。是否继续？`,
      okText: '确认回滚',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        if (!actorId) return;
        setRollingBack(true);
        try {
          const r = await fetch(`/v2/acts/${actorId}/versions`, {
            method: 'POST', headers: authHeaders(),
            body: JSON.stringify({ version: ver }),
          });
          const j = await r.json();
          if (j && j.data !== undefined) {
            message.success(`已回滚到版本 ${  ver}`);
            // Refresh versions list
            const r2 = await fetch(`/v2/acts/${actorId}/versions`, { headers: authHeaders() });
            const j2 = await r2.json();
            if (j2 && j2.data !== undefined) setVersions(j2.data?.items || []);
          } else {
            message.error(j?.error?.message || '回滚失败');
          }
        } catch { message.error('请求失败'); }
        setRollingBack(false);
      },
    });
  };

  const handleDiff = (ver: Version) => {
    if (diffVer === ver.version) { setDiffVer(null); setDiffs([]); return; }
    // 找到目标版本和最接近它的较老版本做对比
    const idx = versions.findIndex(v => v.version === ver.version);
    const prev = idx < versions.length - 1 ? versions[idx + 1] : null;
    if (!prev) {
      setDiffVer(ver.version);
      setDiffs([{ key: '全部', type: 'add', old: undefined, new: '（初始版本，无对比基准）' }]);
      return;
    }
    setDiffVer(ver.version);
    const d = jsonDiff(prev.input_schema, ver.input_schema, 'input_schema')
      .concat(jsonDiff(prev.run_config, ver.run_config, 'run_config'));
    if (prev.source_code !== ver.source_code) {
      d.push({ key: 'source_code', type: 'change', new: `[代码变动，${ver.source_code.length} 字符]` });
    }
    setDiffs(d.length ? d : [{ key: '配置', type: 'same', old: '', new: '无变化' }]);
  };

  if (loading) return <ContentContainer><div className="p-16 text-center text-muted">加载中…</div></ContentContainer>;

  const maxVer = versions.length > 0 ? versions[0].version : 0;

  return (
    <ContentContainer>
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h2 className="m-0 text-lg font-semibold text-body">版本历史</h2>
          <p className="mt-1 text-sm text-muted">每次修改源代码、输入 Schema 或运行配置时自动保存版本快照。</p>
        </div>
      </div>

      {versions.length === 0 ? (
        <EmptyState>暂无版本记录 — 首次编辑源代码或配置后将自动生成。</EmptyState>
      ) : (
        <div className="relative pl-8 before:absolute before:left-[7px] before:top-0 before:bottom-0 before:w-1 before:bg-chip before:content-['']">
          {versions.map((v, i) => {
            const isCurrent = v.version === maxVer && i === 0;
            return (
              <div key={v.id} className={cn(
                "relative border-b border-line py-4 before:absolute before:top-6 before:size-3 before:rounded-full before:border-2 before:border-white before:content-['']",
                isCurrent
                  ? 'rounded-md bg-running-bg pl-10 before:bg-primary'
                  : 'pl-8 before:left-[-1.8rem] before:bg-muted',
              )}>
                <div className="mb-1 flex items-center gap-3">
                  <span className="inline-flex items-center rounded-sm bg-primary px-3 py-1 text-sm font-semibold text-white">v{v.version}</span>
                  {isCurrent && <span className="inline-flex items-center rounded-sm bg-success-bg px-2 py-1 text-sm font-medium text-success">当前</span>}
                  <span className="text-sm text-muted">{v.change_note}</span>
                </div>
                <span className="text-sm text-muted">{new Date(v.created_at).toLocaleString('zh-CN')}</span>
                <div className="mt-3 flex gap-3">
                  <Button size="middle" onClick={() => navigate(`/apify/actors/${actorId}`)} disabled={isCurrent}>
                    查看配置
                  </Button>
                  <Button size="middle" onClick={() => handleRollback(v.version)} disabled={isCurrent || rollingBack}>
                    {rollingBack ? '回滚中…' : '回滚到此版本'}
                  </Button>
                  <Button size="middle" onClick={() => handleDiff(v)}>
                    {diffVer === v.version ? '收起差异' : '对比差异'}
                  </Button>
                </div>
                {diffVer === v.version && diffs.length > 0 && (
                  <div className="mt-4 max-h-[300px] overflow-y-auto rounded-md border border-line bg-bg-muted p-4">
                    {diffs.map((d, di) => (
                      <div key={di} className={cn(
                        'm-1 whitespace-pre-wrap break-all rounded-sm px-3 py-1 font-mono text-sm',
                        d.type === 'add' && 'bg-success-bg text-success',
                        d.type === 'remove' && 'bg-failed-bg text-failed',
                        d.type === 'change' && 'bg-pending-bg text-pending',
                        d.type === 'same' && 'bg-transparent text-body',
                      )}>
                        {d.type === 'add' && `+ ${d.key}: ${d.new}`}
                        {d.type === 'remove' && `- ${d.key}: ${d.old}`}
                        {d.type === 'change' && <>~ {d.key}: <s className="opacity-60">{d.old}</s> → {d.new}</>}
                        {d.type === 'same' && `  ${d.key}: ${d.new}`}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ContentContainer>
  );
}
