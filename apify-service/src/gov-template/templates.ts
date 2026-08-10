/**
 * 政务平台：内置场景模板定义（配置中心数据源）
 *
 * 模板 = 采集参数默认 + 建议解析任务骨架（标准字段名）+ 附件识别规则 + 质检阈值。
 * 定位是「骨架 + 快速上手」：主流建站系统（TRS/webBuilder 等）可直跑，
 * 非主流结构需试采后微调（建站向导引导），不做全自动万能适配。
 *
 * 注意：fields 中 selector 为空的字段在落库时被 parseParseRules 过滤（占位仅用于
 * 向导展示「待配置字段」），模板草案只保证 title/content 可直出。
 */

import type { GovScenarioId } from './scenarios';
import type { ParseFieldLike } from '../parse/parsing-core';
import type { ParseRule } from '../parse/parse-rules';

// ==================== 类型 ====================

export interface GovTemplateQualityThresholds {
  /** 解析命中率下限（0-1）：成功解析快照 / 应解析快照 */
  minHitRate: number;
  /** required 字段空值率上限（0-1） */
  maxEmptyRate: number;
  /** 完整性环比骤降阈值（0-1）：本轮产出 vs 上轮数量跌幅超过即报警 */
  completenessDrop: number;
}

export interface GovTemplateCrawlerDefaults {
  perHostDelayMs: number;
  maxConcurrency: number;
  maxPagesPerRun: number;
  refreshIntervalDays: number;
  respectRobots: boolean;
  snapshot: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
  browserConfig?: { urlPatterns: string[] };
}

export interface GovTemplateConfig {
  crawler: GovTemplateCrawlerDefaults;
  /** 建议解析任务（实例化时原样写入 crawler.parse_tasks） */
  suggestedTasks: Array<{
    id: string;
    name: string;
    description?: string;
    rules: ParseRule[];
  }>;
  /** 附件链接识别正则（阶段 2 消费；留空数组 = 不采附件） */
  attachmentRules: string[];
  qualityThresholds: GovTemplateQualityThresholds;
}

export interface GovTemplate {
  id: string;
  name: string;
  description: string;
  scenario: GovScenarioId;
  builtin: boolean;
  config: GovTemplateConfig;
}

// ==================== 公共默认 ====================

/** 附件识别正则：扩展名兜底 + 上传目录启发（政府附件常挂 /upload /attach 等路径） */
export const COMMON_ATTACHMENT_RULES = [
  '\\.(pdf|doc|docx|xls|xlsx|ppt|pptx|wps|et|dps|ofd|zip|rar|7z)([?#]|$)',
  '/(upload|attach|file|down|download|files?|uploads?)/',
];

export const COMMON_QUALITY_THRESHOLDS: GovTemplateQualityThresholds = {
  minHitRate: 0.8,
  maxEmptyRate: 0.3,
  completenessDrop: 0.5,
};

const BASE_CRAWLER: GovTemplateCrawlerDefaults = {
  perHostDelayMs: 1000,
  maxConcurrency: 3,
  maxPagesPerRun: 5000,
  refreshIntervalDays: 1,
  respectRobots: true,
  snapshot: { keepVersionsPerUrl: 3, maxAgeDays: 90, storeHeaders: true },
  browserConfig: { urlPatterns: [] },
};

/** 列表页链接筛选（栏目链接，回注 frontier） */
const LIST_RULE: ParseRule = {
  urlPattern: 'list|index|column|channel|classid|\\d{6}',
  type: 'list',
  stage: 'category',
  itemLinkSelector: 'a[href]',
};

/** 详情页字段抽取（selector 为空的字段 = 待试采推导的占位，落库时被过滤） */
const detailRule = (fields: ParseFieldLike[]): ParseRule => ({
  urlPattern: 'content|detail|art|show|info|\\d{3,}\\.html',
  type: 'fields',
  fields,
});

/** 兜底：字段抽取失败时的降级（仅标题） */
const FALLBACK_RULE: ParseRule = {
  urlPattern: '',
  type: 'fields',
  fields: [{ name: 'title', selector: 'h1', type: 'string' }],
};

const F = (name: string, selector: string, type: ParseFieldLike['type'] = 'string'): ParseFieldLike => ({
  name,
  selector,
  type,
});

// ==================== 五大场景内置模板 ====================

export const BUILTIN_TEMPLATES: GovTemplate[] = [
  {
    id: 'consultation',
    name: '民众咨询答复',
    description: '政府门户互动交流：咨询、建议、投诉与部门答复（栏目：互动交流/政民互动/在线咨询）',
    scenario: 'consultation',
    builtin: true,
    config: {
      crawler: { ...BASE_CRAWLER, maxConcurrency: 2, maxPagesPerRun: 3000 },
      suggestedTasks: [
        {
          id: 'default',
          name: '咨询答复解析',
          description: '列表→详情两级抽取，标准字段骨架（question/answer 等留空待试采推导）',
          rules: [
            LIST_RULE,
            detailRule([
              F('title', 'h1'),
              F('content', 'div.content'),
              F('question', ''),
              F('questioner', ''),
              F('askAt', ''),
              F('answerer', ''),
              F('answer', ''),
              F('answeredAt', ''),
              F('status', ''),
            ]),
            FALLBACK_RULE,
          ],
        },
      ],
      attachmentRules: COMMON_ATTACHMENT_RULES,
      qualityThresholds: COMMON_QUALITY_THRESHOLDS,
    },
  },
  {
    id: 'announcement',
    name: '官方公告公示',
    description: '门户公告公示栏目：通知公告、政策文件、部门动态（栏目：通知公告/信息公开/政策文件）',
    scenario: 'announcement',
    builtin: true,
    config: {
      crawler: { ...BASE_CRAWLER },
      suggestedTasks: [
        {
          id: 'default',
          name: '公告正文解析',
          description: '列表→详情两级抽取（标题/正文/发文单位/文号）',
          rules: [
            LIST_RULE,
            detailRule([
              F('title', 'h1'),
              F('content', 'div.content'),
              F('issuingOrg', ''),
              F('docNo', ''),
              F('annType', ''),
            ]),
            FALLBACK_RULE,
          ],
        },
      ],
      attachmentRules: COMMON_ATTACHMENT_RULES,
      qualityThresholds: COMMON_QUALITY_THRESHOLDS,
    },
  },
  {
    id: 'tender',
    name: '招投标全量',
    description: '公共资源交易平台：招标/变更/中标/成交/废标公告，核心价值在 PDF 附件归档与项目编号关联串联',
    scenario: 'tender',
    builtin: true,
    config: {
      crawler: { ...BASE_CRAWLER, maxPagesPerRun: 20000 },
      suggestedTasks: [
        {
          id: 'default',
          name: '交易公告解析',
          description: '列表→详情两级抽取；项目编号/金额等字段留空待试采推导，公告类型自动识别，附件规则已预置',
          rules: [
            LIST_RULE,
            detailRule([
              F('title', 'h1'),
              F('content', 'div.content'),
              F('projectName', ''),
              F('tenderNo', ''),
              F('tenderer', ''),
              F('agency', ''),
              F('procurementMethod', ''),
              F('budgetAmount', ''),
              F('winAmount', ''),
              F('winSupplier', ''),
              F('bidOpenAt', ''),
              F('publicPeriod', ''),
              F('industry', ''),
              F('bidDeadline', ''),
              F('docAccess', ''),
              F('qualification', ''),
              F('originalTitle', ''),
              F('changeContent', ''),
              F('candidateRank', ''),
              F('bidPrice', ''),
              F('duration', ''),
              F('failReason', ''),
            ]),
            FALLBACK_RULE,
          ],
        },
      ],
      attachmentRules: COMMON_ATTACHMENT_RULES,
      qualityThresholds: { ...COMMON_QUALITY_THRESHOLDS, maxEmptyRate: 0.4 },
    },
  },
  {
    id: 'recruitment',
    name: '政务招聘',
    description: '政务招考招聘：公务员、事业单位、国企招录公告与阶段公示（笔试/面试/体检/拟录用）',
    scenario: 'recruitment',
    builtin: true,
    config: {
      crawler: { ...BASE_CRAWLER },
      suggestedTasks: [
        {
          id: 'default',
          name: '招聘公告解析',
          description: '列表→详情两级抽取（岗位/单位/人数/公告类型字段骨架）',
          rules: [
            LIST_RULE,
            detailRule([
              F('title', 'h1'),
              F('content', 'div.content'),
              F('positionName', ''),
              F('recruitingOrg', ''),
              F('headcount', ''),
              F('regPeriod', ''),
              F('regMethod', ''),
              F('examTime', ''),
              F('noticeType', ''),
            ]),
            FALLBACK_RULE,
          ],
        },
      ],
      attachmentRules: COMMON_ATTACHMENT_RULES,
      qualityThresholds: COMMON_QUALITY_THRESHOLDS,
    },
  },
  {
    id: 'personnel',
    name: '人事公示',
    description: '干部任免、考核表彰、晋升公示等人事信息（栏目：人事任免/干部工作/公示公告）',
    scenario: 'personnel',
    builtin: true,
    config: {
      crawler: { ...BASE_CRAWLER, maxPagesPerRun: 3000 },
      suggestedTasks: [
        {
          id: 'default',
          name: '人事公示解析',
          description: '列表→详情两级抽取（公示对象/单位/期限字段骨架）',
          rules: [
            LIST_RULE,
            detailRule([
              F('title', 'h1'),
              F('content', 'div.content'),
              F('subject', ''),
              F('subjectOrg', ''),
              F('publicPeriod', ''),
              F('feedback', ''),
            ]),
            FALLBACK_RULE,
          ],
        },
      ],
      attachmentRules: COMMON_ATTACHMENT_RULES,
      qualityThresholds: COMMON_QUALITY_THRESHOLDS,
    },
  },
];

// ==================== 域名规范化（建站实例化） ====================

/**
 * 站点域名 → 起始 URL + 采集域名（去 www、去协议、补协议）
 * 输入示例：czggzy.czs.gov.cn / https://www.xx.gov.cn/jyxx/ → { host: 'xx.gov.cn', url: 'https://xx.gov.cn/jyxx/' }
 */
export function normalizeSiteDomain(input: string): { host: string; url: string } {
  const raw = input.trim();
  if (!raw) throw new Error('域名不能为空');
  let candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(candidate);
  let host = parsed.hostname.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  const path = parsed.pathname !== '/' ? parsed.pathname : '';
  const url = path ? `${parsed.protocol}//${host}${path}${parsed.search}` : `${parsed.protocol}//${host}/`;
  return { host, url };
}
