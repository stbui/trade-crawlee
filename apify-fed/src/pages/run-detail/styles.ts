import styled from 'styled-components';

import { C } from './icons';

// ---- ComplexHeader ----
const CH = styled.div`padding:1.829rem;`;
const CHRow = styled.div`display:flex;align-items:center;gap:0.8rem;margin-bottom:0.4rem;`;
const ActorPillSmall = styled.div`display:flex;align-items:center;gap:0.4rem;`;

// ---- Log ----
const LogBlock = styled.pre`background:#1e1e1e;color:#d4d4d4;border-radius:8px;padding:1.6rem;font-family:'IBM Plex Mono',monospace;font-size:1.371rem;line-height:1.7;min-height:400px;max-height:70vh;overflow-y:auto;margin:0;`;
const JsonBlock = styled.pre`background:${C.bgMuted};border:1px solid ${C.border};border-radius:8px;padding:1.6rem;font-family:'IBM Plex Mono',monospace;font-size:1.371rem;line-height:1.7;overflow-x:auto;margin:0;max-height:70vh;overflow-y:auto;`;

// ---- Inline code ----
const CodeEl = styled.code`background:${C.bgMuted};padding:0.1rem 0.4rem;border-radius:3px;font-family:'IBM Plex Mono',monospace;`;

// ---- Modal ----
const ModalLabel = styled.div`font-size:1.3rem;color:${C.textMuted};margin-bottom:0.4rem;`;
const ModalSection = styled.div`margin-bottom:1.2rem;`;
const CodeBlock = styled.pre`background:#1e1e1e;color:#d4d4d4;border-radius:6px;padding:1.2rem 1.6rem;font-family:'IBM Plex Mono',monospace;font-size:1.3rem;line-height:1.6;overflow-x:auto;margin:0 0 1.2rem;max-height:40vh;overflow-y:auto;position:relative;`;
const CodeBlockCopy = styled.button`position:absolute;top:8px;right:8px;background:rgba(255,255,255,0.1);color:#d4d4d4;border:1px solid rgba(255,255,255,0.2);padding:2px 8px;border-radius:4px;cursor:pointer;&:hover{background:rgba(255,255,255,0.2);}`;

// ---- Output ----
const FlexFill = styled.div`flex:1;min-height:0;overflow:hidden;`;
const FlexColumnFill = styled.div`display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;`;
const DetailObjectPre = styled.pre`margin:0;font-size:12px;line-height:1.5;max-height:240px;overflow:auto;white-space:pre-wrap;word-break:break-word;`;

export {
  CH,
  CHRow,
  ActorPillSmall,
  LogBlock,
  JsonBlock,
  CodeEl,
  ModalLabel,
  ModalSection,
  CodeBlock,
  CodeBlockCopy,
  FlexFill,
  FlexColumnFill,
  DetailObjectPre,
};
