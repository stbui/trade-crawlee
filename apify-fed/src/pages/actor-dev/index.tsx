'use client';

/**
 * Apify Actor Dev — 代码编辑器 + 模板库 + AI 代码生成 + 一键部署运行
 */

import { api } from "@/utils/resource";
import { Button, Input } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { StrokeIcon, ICONS, PageHeader } from '@/components';
import { cn } from '@/components/lib/cn';
import AiChatPanel, { AiToggleBtn } from '@/components/AiChatPanel';
import { apiFetch, getToken } from '../../lib/api-client';


interface Template {
  id:string;name:string;category:string;description:string;icon:string
  sourceCode:string;inputSchema:Record<string, unknown>
  sourceType?:string;httpTemplate?:Record<string, unknown>
}

export default function ActorDevPage(){
  const navigate=useNavigate();
  const [templates, setTemplates]=useState<Template[]>([]);
  const [selected, setSelected]=useState<Template|null>(null);
  const [code, setCode]=useState('');
  const [name, setName]=useState('');
  const [logs, setLogs]=useState<string[]>([]);
  const [running, setRunning]=useState(false);
  const [aiOpen, setAiOpen]=useState(false);

  const handleApplyCode = useCallback((newCode: string, newSchema: Record<string, unknown>) => {
    setCode(newCode);
    if (selected) {
      setSelected({ ...selected, sourceCode: newCode, inputSchema: newSchema });
    }
  }, [selected]);

  useEffect(()=>{
    apiFetch<Template[]>(api.actorTemplates).then(j=>{
      setTemplates(j);setSelected(j[0]);setCode(j[0].sourceCode);setName(j[0].name);
    }).catch(()=>{});
  }, []);

  const selectTemplate=(t:Template)=>{setSelected(t);setCode(t.sourceCode);setName(t.name);};

  const addLog=(msg:string, c?:string)=>{setLogs(l=>[...l.slice(-100), msg]);};

  const handleDeploy=async()=>{
    addLog('🚀 Deploying actor...', 'yellow');
    try{
      const j=await apiFetch<{ id: string }>(api.acts, { method: 'POST',
        body: JSON.stringify({ name, description: selected?.description||'', category: selected?.category||'Custom', sourceType: selected?.sourceType||'crawlee', sourceCode: code, inputSchema: selected?.inputSchema||{}, httpTemplate: selected?.httpTemplate||{}, runConfig: { timeoutSec: 3600, maxConcurrency: 1, memoryLimitMb: 512 } }) });
      addLog(`✅ Actor created: ${j.id}`, 'green');navigate(`/apify/actors/${j.id}/input`);
    }catch(err:any){addLog(`❌ Failed: ${err?.message||'请求失败'}`, 'red');}
  };

  const handleRun=async()=>{
    setRunning(true);addLog('▶️ Starting run...', 'yellow');
    try{
      const j1=await apiFetch<{ id: string }>(api.acts, { method: 'POST',
        body: JSON.stringify({ name, description: selected?.description||'', category: selected?.category||'Custom', sourceType: selected?.sourceType||'crawlee', sourceCode: code, inputSchema: selected?.inputSchema||{}, httpTemplate: selected?.httpTemplate||{} }) });
      const aid=j1.id;addLog(`Actor: ${aid}`, 'green');
      // 运行输入：取模板 inputSchema 的默认值（site 模板缺省 incremental，报表模板缺省配置即用）
      const buildRunInput = () => {
        const props = (selected?.inputSchema?.properties ?? {}) as Record<string, any>;
        const input: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(props)) {
          if (v?.default !== undefined) input[k] = v.default;
        }
        return input;
      };
      const j2=await apiFetch<{ runId?: string; id?: string }>(api.actRuns(aid), { method: 'POST', body: JSON.stringify({ input: buildRunInput() }) });
      const rid=j2?.runId||j2?.id;
      if(rid){
        addLog(`Run started: ${rid}`, 'green');
        const tk=getToken();
        const evt=new EventSource(`${api.runLogStream(rid)}${tk?`?token=${encodeURIComponent(tk)}`:''}`);
        evt.onmessage=(e)=>{const d=JSON.parse(e.data);
          if(d.type==='log')addLog(`[${d.timestamp}] ${d.message}`);
          if(d.type==='status')addLog(`📊 Status: ${d.status}`, d.status==='succeeded'?'green':d.status==='failed'?'red':'yellow');
          if(d.type==='done'){addLog('✅ Run finished', 'green');evt.close();setRunning(false);}
        };
        evt.onerror=()=>{evt.close();setRunning(false);};
      }else{addLog('❌ Failed to start run', 'red');setRunning(false);}
    }catch(err:any){addLog(`❌ Failed: ${err?.message||'请求失败'}`, 'red');setRunning(false);}
  };

  return<div className="page flex h-[calc(100vh-60px)] flex-col">
    <div className="flex items-center justify-between border-b border-line p-7"><div className="flex items-center justify-between"><h1 className="m-0 font-sans text-2xl font-semibold leading-8">{name||'Actor Dev'}</h1><div style={{ display: 'flex', gap: '12px' }}><Button disabled={running} onClick={handleDeploy} icon={<StrokeIcon d={ICONS.code} />}>部署</Button><Button type="primary" disabled={running} onClick={handleRun} icon={<StrokeIcon d={ICONS.play} />}>测试运行</Button></div></div></div>
    <div className="flex flex-1 overflow-hidden">
      <div className="w-[280px] shrink-0 overflow-y-auto border-r border-line p-5">
        <div className="mb-3 text-lg font-semibold uppercase tracking-[0.5px] text-muted">模板</div>
        {templates.map(t=><div key={t.id} onClick={()=>selectTemplate(t)} className={cn(
          'mb-3 cursor-pointer rounded-lg border p-4 transition-all duration-100 hover:border-primary',
          selected?.id===t.id ? 'border-primary bg-primary/3' : 'border-line bg-surface',
        )}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><span>{t.icon}</span><span className="mb-1 block text-base font-semibold">{t.name}</span></div>
          <div className="text-sm leading-6 text-muted">{t.description}</div><div className="mt-1 inline-flex rounded-xs bg-chip px-2 py-1 text-sm text-muted">{t.category}</div>
        </div>)}
      </div>
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-line bg-bg-muted px-5 py-3">
          <div className="flex items-center gap-3">
            <Input bordered={false} value={name} onChange={e=>setName(e.target.value)} placeholder="Actor name..." className="text-base font-semibold" style={{ width: 200 }} />
            {selected&&<span className="text-sm text-muted">{selected.category} · TypeScript</span>}
          </div>
          <AiToggleBtn $active={aiOpen} onClick={() => setAiOpen(v => !v)}>
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M12 2l2.4 7.2L22 9.5l-5.8 5.2 1.7 7.3L12 17.5 6.1 22l1.7-7.3L2 9.5l7.6-.3L12 2z"/></svg>
            AI
          </AiToggleBtn>
        </div>
        <div className="relative flex-1 overflow-hidden"><textarea value={code} onChange={e=>setCode(e.target.value)} spellCheck={false} placeholder="// Write your Crawlee actor code here..." className="size-full resize-none border-0 bg-code-bg p-6 font-mono text-sm leading-6 text-code-text outline-none [tab-size:2]"/></div>
        <div className="h-[200px] overflow-y-auto border-t border-line bg-code-bg px-6 py-4 font-mono text-sm leading-6 text-code-text">{logs.map((l, i)=><div key={i} className={l.includes('✅')||l.includes('succeeded')?'text-success':l.includes('❌')||l.includes('Failed')?'text-failed':l.includes('▶️')||l.includes('🚀')?'text-star':'text-code-text'}>{l}</div>)}</div>
      </div>
      <AiChatPanel
        open={aiOpen}
        onToggle={() => setAiOpen(v => !v)}
        currentCode={code}
        inputSchema={selected?.inputSchema || {}}
        onApplyCode={handleApplyCode}
      />
    </div>
  </div>;
}
