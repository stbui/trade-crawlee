/**
 * 招投标公告类型自动识别（纯函数）
 *
 * 8 类：招标公告 / 资格预审公告 / 澄清答疑 / 变更公告 / 中标候选人公示 / 中标结果公告 / 流标废标 / 单一来源公示。
 * 标题关键词优先（政务交易平台标题惯例带类型词），标题未命中时正文前 300 字强信号词兜底（流标/废标/采购失败）。
 * 规则按特定→通用排序（单一来源 > 废标 > 资格预审 > 澄清 > 变更 > 候选人 > 结果 > 招标），互斥命中。
 */

export type TenderAnnounceType =
  | 'tender'
  | 'prequal'
  | 'clarification'
  | 'change'
  | 'candidate'
  | 'result'
  | 'failed'
  | 'single-source';

export const TENDER_TYPE_CODES: TenderAnnounceType[] = [
  'tender', 'prequal', 'clarification', 'change', 'candidate', 'result', 'failed', 'single-source',
];

export const TENDER_TYPE_LABELS: Record<TenderAnnounceType, string> = {
  tender: '招标公告',
  prequal: '资格预审公告',
  clarification: '澄清答疑',
  change: '变更公告',
  candidate: '中标候选人公示',
  result: '中标结果公告',
  failed: '流标/废标',
  'single-source': '单一来源公示',
};

/** 标题规则（按优先级顺序） */
const TITLE_RULES: Array<[TenderAnnounceType, RegExp[]]> = [
  ['single-source', [/单一来源/]],
  ['failed', [/废标/, /流标/, /终止(招标|采购|项目)/, /采购失败/]],
  ['prequal', [/资格预审/]],
  ['clarification', [/澄清/, /答疑/, /补遗/, /补正/]],
  ['change', [/变更/, /更正/, /补充公告/]],
  ['candidate', [/中标候选人/, /成交候选人/, /候选人公示/, /评标结果公示/]],
  ['result', [/中标结果/, /中标公告/, /成交结果/, /成交公告/, /结果公告/, /中标（成交）/, /中标成交/]],
  ['tender', [/招标公告/, /公开招标/, /竞争性磋商/, /竞争性谈判/, /询价公告/, /磋商公告/, /谈判公告/, /采购公告/, /招标/]],
];

/** 正文兜底强信号（仅用于标题未命中的保守场景） */
const BODY_FALLBACK: Array<[TenderAnnounceType, RegExp[]]> = [
  ['failed', [/流标/, /废标/, /采购失败/]],
];

/** 识别公告类型；无法识别返回 null */
export function detectAnnounceType(title: string, content?: string): TenderAnnounceType | null {
  const t = (title || '').trim();
  if (t) {
    for (const [type, patterns] of TITLE_RULES) {
      if (patterns.some((re) => re.test(t))) return type;
    }
  }
  if (content) {
    const body = content.slice(0, 300);
    for (const [type, patterns] of BODY_FALLBACK) {
      if (patterns.some((re) => re.test(body))) return type;
    }
  }
  return null;
}

export function announceTypeLabel(type: TenderAnnounceType | null): string {
  return type ? TENDER_TYPE_LABELS[type] : '';
}
