'use client';

/**
 * Apify Actor Dev — 代码编辑器 + 模板库 + AI 代码生成 + 一键部署运行
 */

import { Button, Input } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';

import { THEME, StrokeIcon, ICONS, PageHeader } from '@/components';
import { cn } from '@/components/lib/cn';
import AiChatPanel, { AiToggleBtn } from '@/components/AiChatPanel';

const theme = THEME;


interface Template {
  id:string;name:string;category:string;description:string;icon:string
  sourceCode:string;inputSchema:Record<string, unknown>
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
    fetch('/api/actor-templates').then(r=>r.json()).then(j=>{
      if(j.error_code===0){setTemplates(j.data);setSelected(j.data[0]);setCode(j.data[0].sourceCode);setName(j.data[0].name);}
    });
  }, []);

  const selectTemplate=(t:Template)=>{setSelected(t);setCode(t.sourceCode);setName(t.name);};

  const addLog=(msg:string, c?:string)=>{setLogs(l=>[...l.slice(-100), msg]);};

  const handleDeploy=async()=>{
    addLog('🚀 Deploying actor...', 'yellow');
    const r=await fetch('/api/actors', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description: selected?.description||'', category: selected?.category||'Custom', sourceType: 'crawlee', sourceCode: code, inputSchema: selected?.inputSchema||{}, runConfig: { timeoutSec: 3600, maxConcurrency: 1, memoryLimitMb: 512 } }) });
    const j=await r.json();
    if(j.error_code===0){addLog(`✅ Actor created: ${j.data.id}`, 'green');navigate(`/apify/actors/${j.data.id}/input`);}
    else addLog(`❌ Failed: ${j.msg}`, 'red');
  };

  const handleRun=async()=>{
    setRunning(true);addLog('▶️ Starting run...', 'yellow');
    const r1=await fetch('/api/actors', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description: selected?.description||'', category: selected?.category||'Custom', sourceType: 'crawlee', sourceCode: code, inputSchema: selected?.inputSchema||{} }) });
    const j1=await r1.json();
    if(j1.error_code!==0){addLog('❌ Failed to create actor', 'red');setRunning(false);return;}
    const aid=j1.data.id;addLog(`Actor: ${aid}`, 'green');
    const r2=await fetch(`/api/actors/${aid}/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: { startUrls: ['https://example.com'] } }) });
    const j2=await r2.json();
    const rid=j2.data?.runId||j2.data?.id;
    if(j2.error_code===0 && rid){
      addLog(`Run started: ${rid}`, 'green');
      const evt=new EventSource(`/api/runs/${rid}/log/stream`);
      evt.onmessage=(e)=>{const d=JSON.parse(e.data);
        if(d.type==='log')addLog(`[${d.timestamp}] ${d.message}`);
        if(d.type==='status')addLog(`📊 Status: ${d.status}`, d.status==='succeeded'?'green':d.status==='failed'?'red':'yellow');
        if(d.type==='done'){addLog('✅ Run finished', 'green');evt.close();setRunning(false);}
      };
      evt.onerror=()=>{evt.close();setRunning(false);};
    }else{addLog('❌ Failed to start run', 'red');setRunning(false);}
  };

  return<div className="flex h-[calc(100vh-60px)] min-h-full flex-col bg-white font-sans text-base text-neutral-900">
    <div className="flex items-center justify-between border-b border-neutral-200 p-7"><div className="flex items-center justify-between"><h1 className="m-0 font-sans text-4xl font-semibold leading-[44px]">{name||'Actor Dev'}</h1><div style={{ display: 'flex', gap: '0.8rem' }}><Button disabled={running} onClick={handleDeploy} icon={<StrokeIcon d={ICONS.code} />}>部署</Button><Button type="primary" disabled={running} onClick={handleRun} icon={<StrokeIcon d={ICONS.play} />}>测试运行</Button></div></div></div>
    <div className="flex flex-1 overflow-hidden">
      <div className="w-[280px] shrink-0 overflow-y-auto border-r border-neutral-200 p-5">
        <div className="mb-3 text-lg font-semibold uppercase tracking-[0.5px] text-neutral-500">模板</div>
        {templates.map(t=><div key={t.id} onClick={()=>selectTemplate(t)} className={cn(
          'mb-3 cursor-pointer rounded-lg border p-4 transition-all duration-100 hover:border-primary',
          selected?.id===t.id ? 'border-primary bg-primary/3' : 'border-neutral-200 bg-white',
        )}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><span>{t.icon}</span><span className="mb-0.5 block text-xl font-semibold">{t.name}</span></div>
          <div className="text-lg leading-normal text-neutral-500">{t.description}</div><div className="mt-1 inline-flex rounded-xs bg-chip px-1.5 py-0.5 text-lg text-neutral-500">{t.category}</div>
        </div>)}
      </div>
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-100 px-5 py-3">
          <div className="flex items-center gap-3">
            <Input bordered={false} value={name} onChange={e=>setName(e.target.value)} placeholder="Actor name..." className="text-xl font-semibold" style={{ width: 200 }} />
            {selected&&<span className="text-lg text-neutral-500">{selected.category} · TypeScript</span>}
          </div>
          <AiToggleBtn $active={aiOpen} onClick={() => setAiOpen(v => !v)}>
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M12 2l2.4 7.2L22 9.5l-5.8 5.2 1.7 7.3L12 17.5 6.1 22l1.7-7.3L2 9.5l7.6-.3L12 2z"/></svg>
            AI
          </AiToggleBtn>
        </div>
        <div className="relative flex-1 overflow-hidden"><textarea value={code} onChange={e=>setCode(e.target.value)} spellCheck={false} placeholder="// Write your Crawlee actor code here..." className="size-full resize-none border-0 bg-[#1e1e1e] p-6 font-mono text-xl leading-relaxed text-[#d4d4d4] outline-none [tab-size:2]"/></div>
        <div className="h-[200px] overflow-y-auto border-t border-neutral-200 bg-[#1e1e1e] px-6 py-4 font-mono text-lg leading-normal text-[#d4d4d4]">{logs.map((l, i)=><div key={i} className={l.includes('✅')||l.includes('succeeded')?'text-success':l.includes('❌')||l.includes('Failed')?'text-failed':l.includes('▶️')||l.includes('🚀')?'text-star':'text-[#d4d4d4]'}>{l}</div>)}</div>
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
