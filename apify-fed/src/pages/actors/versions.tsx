'use client';

/**
 * Actor 版本管理 — 版本列表 + 回滚 + 差异对比
 */

import { App, Modal, Tooltip } from 'antd';
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import styled from 'styled-components';

import { THEME } from '@/components';

const C = THEME;

const Wrapper = styled.div`padding: 2.4rem;`;
const Header = styled.div`display:flex;align-items:center;justify-content:space-between;margin-bottom:2rem;`;
const Title = styled.h2`font-size:1.6rem;font-weight:600;color:${C.text};margin:0;`;
const Desc = styled.p`font-size:1.2rem;color:${C.textMuted};margin:0.4rem 0 0;`;

const Timeline = styled.div`position:relative;padding-left:2rem;&::before{content:'';position:absolute;left:7px;top:0;bottom:0;width:2px;background:${C.border};}`;
const TimelineItem = styled.div<{ $isCurrent: boolean }>`
  position:relative;padding:1rem 0 1rem 2rem;border-bottom:1px solid ${C.sep};
  background:${p => p.$isCurrent ? C.infoBg : 'transparent'};border-radius:${p => p.$isCurrent ? '6px' : '0'};
  padding-left:${p => p.$isCurrent ? '2.4rem' : '2rem'};
  &::before{
    content:'';position:absolute;left:-1.8rem;top:1.6rem;width:12px;height:12px;border-radius:50%;
    background:${p => p.$isCurrent ? C.primary : C.textMuted};border:2px solid #fff;
  }
`;
const VersionHeader = styled.div`display:flex;align-items:center;gap:0.8rem;margin-bottom:0.4rem;`;
const VersionTag = styled.span`display:inline-flex;align-items:center;padding:0.2rem 0.8rem;border-radius:4px;font-size:1.2rem;font-weight:600;background:${C.primary};color:#fff;`;
const CurrentTag = styled.span`display:inline-flex;align-items:center;padding:0.1rem 0.6rem;border-radius:4px;font-size:1.1rem;background:${C.successBg};color:${C.successText};font-weight:500;`;
const Note = styled.span`font-size:1.2rem;color:${C.textMuted};`;
const Time = styled.span`font-size:1.1rem;color:${C.textMuted};`;
const Actions = styled.div`display:flex;gap:0.6rem;margin-top:0.6rem;`;
const BtnS = styled.button`display:inline-flex;align-items:center;justify-content:center;border:1px solid ${C.border};color:${C.text};background:${C.bgMuted};font-size:1.2rem;font-weight:500;height:28px;padding:0 10px;border-radius:6px;cursor:pointer;&:hover{background:#e8e8e8;}&:disabled{opacity:0.4;cursor:default;}`;

const DiffPanel = styled.div`margin-top:1rem;padding:1rem;background:${C.bgMuted};border:1px solid ${C.border};border-radius:6px;max-height:300px;overflow-y:auto;`;
const DiffLine = styled.div<{ $type: 'add' | 'remove' | 'change' | 'same' }>`
  padding:0.2rem 0.6rem;font-size:1.2rem;font-family:IBM Plex Mono,monospace;
  background:${p => p.$type === 'add' ? C.successBg : p.$type === 'remove' ? C.dangerBg : p.$type === 'change' ? C.warnBg : 'transparent'};
  color:${p => p.$type === 'add' ? C.successText : p.$type === 'remove' ? C.dangerText : p.$type === 'change' ? C.warnText : C.text};
  margin:0.1rem 0;border-radius:3px;white-space:pre-wrap;word-break:break-all;
`;

const Empty = styled.div`padding:4rem 0;text-align:center;color:${C.textMuted};font-size:1.4rem;`;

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
    fetch(`/api/actors/${actorId}/versions`)
      .then(r => r.json())
      .then(j => { if (j.error_code === 0) setVersions(j.data.items || []); })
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
          const r = await fetch(`/api/actors/${actorId}/versions`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version: ver }),
          });
          const j = await r.json();
          if (j.error_code === 0) {
            message.success(`已回滚到版本 ${  ver}`);
            // Refresh versions list
            const r2 = await fetch(`/api/actors/${actorId}/versions`);
            const j2 = await r2.json();
            if (j2.error_code === 0) setVersions(j2.data.items || []);
          } else {
            message.error(j.msg || '回滚失败');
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

  if (loading) return <Wrapper><div style={{ textAlign: 'center', padding: '4rem', color: C.textMuted }}>加载中…</div></Wrapper>;

  const maxVer = versions.length > 0 ? versions[0].version : 0;

  return (
    <Wrapper>
      <Header>
        <div>
          <Title>版本历史</Title>
          <Desc>每次修改源代码、输入 Schema 或运行配置时自动保存版本快照。</Desc>
        </div>
      </Header>

      {versions.length === 0 ? (
        <Empty>暂无版本记录 — 首次编辑源代码或配置后将自动生成。</Empty>
      ) : (
        <Timeline>
          {versions.map((v, i) => {
            const isCurrent = v.version === maxVer && i === 0;
            return (
              <TimelineItem key={v.id} $isCurrent={isCurrent}>
                <VersionHeader>
                  <VersionTag>v{v.version}</VersionTag>
                  {isCurrent && <CurrentTag>当前</CurrentTag>}
                  <Note>{v.change_note}</Note>
                </VersionHeader>
                <Time>{new Date(v.created_at).toLocaleString('zh-CN')}</Time>
                <Actions>
                  <BtnS onClick={() => navigate(`/apify/actors/${actorId}`)} disabled={isCurrent}>
                    查看配置
                  </BtnS>
                  <BtnS onClick={() => handleRollback(v.version)} disabled={isCurrent || rollingBack}>
                    {rollingBack ? '回滚中…' : '回滚到此版本'}
                  </BtnS>
                  <BtnS onClick={() => handleDiff(v)}>
                    {diffVer === v.version ? '收起差异' : '对比差异'}
                  </BtnS>
                </Actions>
                {diffVer === v.version && diffs.length > 0 && (
                  <DiffPanel>
                    {diffs.map((d, di) => (
                      <DiffLine key={di} $type={d.type}>
                        {d.type === 'add' && `+ ${d.key}: ${d.new}`}
                        {d.type === 'remove' && `- ${d.key}: ${d.old}`}
                        {d.type === 'change' && <>~ {d.key}: <s style={{ opacity: 0.6 }}>{d.old}</s> → {d.new}</>}
                        {d.type === 'same' && `  ${d.key}: ${d.new}`}
                      </DiffLine>
                    ))}
                  </DiffPanel>
                )}
              </TimelineItem>
            );
          })}
        </Timeline>
      )}
    </Wrapper>
  );
}
