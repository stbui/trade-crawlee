'use client';

import styled from 'styled-components';

import { THEME, StrokeIcon, ICONS } from '@/components';
/**
 * Insights > Monetization 子页 — 1:1 复刻官方
 * 收益统计 + 收入趋势 + 付费用户数据
 */

const theme = THEME;



const Section=styled.div`max-width:1100px;padding-top:2.4rem;`;
const SectionTitle=styled.h2`font-size:1.829rem;font-weight:600;color:${THEME.text};margin:0 0 1.6rem;`;

// Stats
const StatGrid=styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1.2rem;margin-bottom:2.4rem;`;
const StatCard=styled.div`background:${THEME.bg};border:1px solid ${THEME.border};border-radius:8px;padding:1.6rem;`;
const StatLabel=styled.div`font-size:1.371rem;color:${THEME.textMuted};margin-bottom:0.4rem;`;
const StatValue=styled.div`font-size:2.286rem;font-weight:650;color:${THEME.primary};`;
const StatChange=styled.span<{$up:boolean}>`font-size:1.2rem;font-weight:500;color:${p=>p.$up?theme.successText:theme.dangerText};margin-left:0.6rem;`;

// Row
const Row=styled.div`display:grid;grid-template-columns:1fr 1fr;gap:1.6rem;margin-bottom:2.4rem;@media(max-width:800px){grid-template-columns:1fr;}`;

// Card
const Card=styled.div`background:${THEME.bg};border:1px solid ${THEME.border};border-radius:8px;overflow:hidden;`;
const CardHeader=styled.div`padding:1.2rem 1.6rem;border-bottom:1px solid ${THEME.border};font-size:1.6rem;font-weight:600;color:${THEME.text};`;
const CardBody=styled.div`padding:1.6rem;`;
const ChartPh=styled.div`background:${THEME.bgMuted};border-radius:6px;min-height:220px;display:flex;align-items:center;justify-content:center;color:${THEME.textMuted};font-size:1.371rem;`;

// Table
const Tbl=styled.table`width:100%;border-collapse:separate;border-spacing:0;`;
const TH=styled.th`padding:0.8rem 1.2rem;text-align:left;font-size:1.371rem;font-weight:600;color:${THEME.textMuted};border-bottom:1px solid ${THEME.border};&.right{text-align:right;}`;
const TD=styled.td`padding:0.8rem 1.2rem;font-size:1.486rem;color:${THEME.text};border-bottom:1px solid ${THEME.border};&:last-child{border-bottom:none;}&.right{text-align:right;}&.muted{color:${THEME.textMuted};}`;
const Badge=styled.span<{$c:string}>`display:inline-flex;padding:0.2rem 0.6rem;border-radius:4px;font-size:1.2rem;font-weight:500;background:${p=>p.$c==='green'?theme.successBg:'#f0f0f0'};color:${p=>p.$c==='green'?theme.successText:theme.textMuted};`;

// TODO: 接入真实 Monetization API

export default function MonetizationPage(){
  return <Section>
    <StatGrid>
      <StatCard><StatLabel>总收入</StatLabel><StatValue>—</StatValue></StatCard>
      <StatCard><StatLabel>月收入</StatLabel><StatValue>—</StatValue></StatCard>
      <StatCard><StatLabel>付费执行器</StatLabel><StatValue>—</StatValue></StatCard>
      <StatCard><StatLabel>活跃订阅者</StatLabel><StatValue>—</StatValue></StatCard>
    </StatGrid>

    <Row>
      <Card>
        <CardHeader>收入趋势</CardHeader>
        <CardBody><ChartPh>📈 Integrate @ant-design/charts with revenue data</ChartPh></CardBody>
      </Card>
      <Card>
        <CardHeader>收入排行</CardHeader>
        <CardBody><ChartPh>🏆 Integrate @ant-design/charts with earning data</ChartPh></CardBody>
      </Card>
    </Row>

    <SectionTitle>最近交易</SectionTitle>
    <div style={{ padding: '3rem', textAlign: 'center', color: theme.textMuted, fontSize: '1.4rem' }}>暂无交易记录</div>
  </Section>;
}
