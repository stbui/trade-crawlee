'use client';

/**
 * Apify Actor Dev — 代码编辑器 + 模板库 + AI 代码生成 + 一键部署运行
 */

import { Button, Input } from 'antd';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import styled from 'styled-components';

import { THEME, StrokeIcon, ICONS } from '@/components';
import AiChatPanel, { AiToggleBtn } from '@/components/AiChatPanel';

const theme = THEME;

const Page=styled.div`background:#fff;min-height:100%;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;font-size:16px;color:${THEME.text};display:flex;flex-direction:column;height:calc(100vh - 60px);`;
const PH=styled.div`padding:1.829rem;border-bottom:1px solid ${THEME.sep};`;
const PHTR=styled.div`display:flex;justify-content:space-between;align-items:center;`;
const PHH=styled.h1`font-size:2.286rem;line-height:2.743rem;font-weight:650;font-family:Inter,sans-serif;margin:0;`;


const Body=styled.div`display:flex;flex:1;overflow:hidden;`;
const Sidebar=styled.div`width:280px;border-right:1px solid ${THEME.sep};overflow-y:auto;padding:1.2rem;flex-shrink:0;`;
const SideTitle=styled.div`font-size:1.2rem;font-weight:600;color:${THEME.textMuted};text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.8rem;`;
const TemplateCard=styled.div<{$active?:boolean}>`
  padding:1rem;border:1px solid ${p=>p.$active?theme.primary:theme.border};border-radius:8px;margin-bottom:0.8rem;cursor:pointer;
  background:${p=>p.$active?`${THEME.primary}08`:theme.bg};transition:all 0.12s;
  &:hover{border-color:${THEME.primary};}
  .name{font-size:1.4rem;font-weight:600;margin-bottom:0.2rem;}
  .desc{font-size:1.2rem;color:${THEME.textMuted};line-height:1.5;}
  .cat{display:inline-flex;padding:0.1rem 0.4rem;border-radius:3px;background:${THEME.chipBg};font-size:1.1rem;color:${THEME.textMuted};margin-top:0.4rem;}
`;

const Main=styled.div`flex:1;display:flex;flex-direction:column;overflow:hidden;`;
const Toolbar=styled.div`display:flex;align-items:center;justify-content:space-between;padding:0.8rem 1.2rem;border-bottom:1px solid ${THEME.sep};background:${THEME.bgMuted};`;
const ToolbarLeft=styled.div`display:flex;align-items:center;gap:0.8rem;`;
const EditorWrap=styled.div`flex:1;overflow:hidden;position:relative;`;
const CodeArea=styled.textarea`
  width:100%;height:100%;border:none;outline:none;resize:none;padding:1.6rem;
  font-family:'IBM Plex Mono',Consolas,monospace;font-size:1.4rem;line-height:1.7;
  color:#d4d4d4;background:#1e1e1e;tab-size:2;
`;
const Output=styled.div`height:200px;border-top:1px solid ${THEME.sep};background:#1e1e1e;color:#d4d4d4;padding:1rem 1.6rem;font-family:'IBM Plex Mono',monospace;font-size:1.2rem;line-height:1.6;overflow-y:auto;`;
const LogLine=styled.div<{$c?:string}>`color:${p=>p.$c==='green'?theme.successText:p.$c==='red'?theme.dangerText:p.$c==='yellow'?'#ffc53d':'#d4d4d4'};`;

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

  return<Page>
    <PH><PHTR><PHH>{name||'Actor Dev'}</PHH><div style={{ display: 'flex', gap: '0.8rem' }}><Button disabled={running} onClick={handleDeploy} icon={<StrokeIcon d={ICONS.code} />}>部署</Button><Button type="primary" disabled={running} onClick={handleRun} icon={<StrokeIcon d={ICONS.play} />}>测试运行</Button></div></PHTR></PH>
    <Body>
      <Sidebar>
        <SideTitle>模板</SideTitle>
        {templates.map(t=><TemplateCard key={t.id} $active={selected?.id===t.id} onClick={()=>selectTemplate(t)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><span>{t.icon}</span><span className="name">{t.name}</span></div>
          <div className="desc">{t.description}</div><div className="cat">{t.category}</div>
        </TemplateCard>)}
      </Sidebar>
      <Main>
        <Toolbar>
          <ToolbarLeft>
            <Input bordered={false} value={name} onChange={e=>setName(e.target.value)} placeholder="Actor name..." style={{ fontSize: '1.4rem', fontWeight: 600, width: 200, fontFamily: 'Inter,sans-serif' }} />
            {selected&&<span style={{ fontSize: '1.2rem', color: THEME.textMuted }}>{selected.category} · TypeScript</span>}
          </ToolbarLeft>
          <AiToggleBtn $active={aiOpen} onClick={() => setAiOpen(v => !v)}>
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M12 2l2.4 7.2L22 9.5l-5.8 5.2 1.7 7.3L12 17.5 6.1 22l1.7-7.3L2 9.5l7.6-.3L12 2z"/></svg>
            AI
          </AiToggleBtn>
        </Toolbar>
        <EditorWrap><CodeArea value={code} onChange={e=>setCode(e.target.value)} spellCheck={false} placeholder="// Write your Crawlee actor code here..."/></EditorWrap>
        <Output>{logs.map((l, i)=><LogLine key={i} $c={l.includes('✅')||l.includes('succeeded')?'green':l.includes('❌')||l.includes('Failed')?'red':l.includes('▶️')||l.includes('🚀')?'yellow':undefined}>{l}</LogLine>)}</Output>
      </Main>
      <AiChatPanel
        open={aiOpen}
        onToggle={() => setAiOpen(v => !v)}
        currentCode={code}
        inputSchema={selected?.inputSchema || {}}
        onApplyCode={handleApplyCode}
      />
    </Body>
  </Page>;
}
