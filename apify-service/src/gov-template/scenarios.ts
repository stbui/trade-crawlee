/**
 * 五大政务场景标准 Schema（阶段 0 地基）
 *
 * 场景 = 标准字段（公共核 + 场景扩展）+ 统一一级分类码表。
 * dataset item 用标准字段名落库（模板实例化时 parseTasks 字段名对齐），
 * 质检空值率按 required 字段统计，导出按场景字段输出。
 */

export type GovScenarioId = 'consultation' | 'announcement' | 'tender' | 'recruitment' | 'personnel';

export type GovFieldType = 'string' | 'number' | 'date' | 'array' | 'object';

export interface GovField {
  /** 标准字段名（dataset item 键） */
  name: string;
  /** 中文标签 */
  label: string;
  type: GovFieldType;
  /** 质检必填字段（空值率按此统计） */
  required?: boolean;
  description?: string;
}

export interface GovCategory {
  /** 统一分类码（站点 categoryRules codeMap 的 value 侧用中文 label，code 用于统计聚合） */
  code: string;
  label: string;
}

export interface GovScenario {
  id: GovScenarioId;
  /** 场景名（模板/建站向导展示） */
  name: string;
  description: string;
  /** 场景扩展字段（不含公共核） */
  fields: GovField[];
  /** 统一一级分类码表 */
  categories: GovCategory[];
}

/** 公共核字段（所有场景共享，dataset item 顶层键） */
export const GOV_COMMON_FIELDS: GovField[] = [
  { name: 'title', label: '标题', type: 'string', required: true, description: '正文标题' },
  { name: 'content', label: '正文', type: 'string', required: true, description: '正文全文' },
  { name: 'publishAt', label: '发布时间', type: 'date', required: true, description: '站点公布时间' },
  { name: 'sourceUrl', label: '来源链接', type: 'string', required: true },
  { name: 'sourceOrg', label: '来源单位', type: 'string', description: '发布/来源单位（场景字段也提供同义时以场景为准）' },
  { name: 'category', label: '统一分类', type: 'string', description: '场景一级分类 label' },
  { name: 'attachments', label: '附件', type: 'array', description: '[{name, url}] 附件清单（附件采集回填）' },
  { name: 'snapshotId', label: '快照', type: 'string', description: '来源快照 id' },
  { name: 'crawledAt', label: '抓取时间', type: 'date' },
];

export const GOV_SCENARIOS: Record<GovScenarioId, GovScenario> = {
  consultation: {
    id: 'consultation',
    name: '民众咨询答复',
    description: '政府门户互动交流栏目：民众咨询、建议、投诉与部门答复',
    fields: [
      { name: 'question', label: '咨询内容', type: 'string', required: true },
      { name: 'askAt', label: '咨询时间', type: 'date', required: true },
      { name: 'questioner', label: '咨询人', type: 'string', description: '常匿名/脱敏' },
      { name: 'answerer', label: '答复单位', type: 'string', required: true },
      { name: 'answer', label: '答复内容', type: 'string', required: true },
      { name: 'answeredAt', label: '答复时间', type: 'date' },
      { name: 'status', label: '办理状态', type: 'string', description: '已答复/办理中等' },
    ],
    categories: [
      { code: 'zx', label: '咨询' },
      { code: 'jy', label: '建议' },
      { code: 'ts', label: '投诉' },
      { code: 'qt', label: '其他' },
    ],
  },
  announcement: {
    id: 'announcement',
    name: '官方公告公示',
    description: '政府门户公告公示栏目：通知公告、政策文件、部门动态',
    fields: [
      { name: 'issuingOrg', label: '发文单位', type: 'string' },
      { name: 'docNo', label: '文号', type: 'string' },
      { name: 'annType', label: '公告类型', type: 'string', description: '通知/公告/公示/政策文件' },
    ],
    categories: [
      { code: 'tzgg', label: '通知公告' },
      { code: 'zcwj', label: '政策文件' },
      { code: 'bmdt', label: '部门动态' },
      { code: 'qt', label: '其他' },
    ],
  },
  tender: {
    id: 'tender',
    name: '招投标全量',
    description: '公共资源交易平台：招标/变更/中标/成交/废标公告，含 PDF 附件，项目编号关联串联',
    fields: [
      { name: 'projectName', label: '项目名称', type: 'string', required: true },
      { name: 'tenderNo', label: '项目编号', type: 'string', required: true, description: '项目唯一关联标识（招标/变更/中标串联）' },
      { name: 'tenderer', label: '招标人/采购单位', type: 'string' },
      { name: 'agency', label: '代理机构', type: 'string' },
      { name: 'procurementMethod', label: '采购方式', type: 'string', description: '公开招标/竞争性磋商/询价等' },
      { name: 'budgetAmount', label: '预算金额', type: 'number' },
      { name: 'winAmount', label: '中标金额', type: 'number' },
      { name: 'winSupplier', label: '中标供应商', type: 'string' },
      { name: 'bidOpenAt', label: '开标时间', type: 'date' },
      { name: 'publicPeriod', label: '公示期限', type: 'string' },
      { name: 'industry', label: '行业分类', type: 'string', description: '工程/服务/货物/土地产权等' },
      { name: 'tenderType', label: '公告类型', type: 'string', required: true, description: '自动识别：招标公告/资格预审/澄清答疑/变更公告/中标候选人/中标结果/流标废标/单一来源' },
      // 差异化扩展字段（按公告类型适用）
      { name: 'bidDeadline', label: '投标截止时间', type: 'date', description: '招标公告' },
      { name: 'docAccess', label: '招标文件获取方式', type: 'string', description: '招标公告' },
      { name: 'qualification', label: '资格要求', type: 'string', description: '招标公告' },
      { name: 'originalTitle', label: '原公告名称', type: 'string', description: '变更/澄清公告' },
      { name: 'changeContent', label: '变更内容', type: 'string', description: '变更/澄清公告' },
      { name: 'candidateRank', label: '中标候选人排序', type: 'string', description: '中标公示' },
      { name: 'bidPrice', label: '投标报价', type: 'number', description: '中标公示' },
      { name: 'duration', label: '工期', type: 'string', description: '中标公示' },
      { name: 'failReason', label: '流标原因', type: 'string', description: '流标/废标公告' },
    ],
    categories: [
      { code: 'gcjs', label: '工程建设' },
      { code: 'zfcg', label: '政府采购' },
      { code: 'tdkc', label: '土地矿产' },
      { code: 'cqjy', label: '产权交易' },
      { code: 'qt', label: '其他' },
    ],
  },
  recruitment: {
    id: 'recruitment',
    name: '政务招聘',
    description: '政务招考招聘：公务员、事业单位、国企招录公告与阶段公示',
    fields: [
      { name: 'positionName', label: '岗位名称', type: 'string', required: true },
      { name: 'recruitingOrg', label: '招聘单位', type: 'string', required: true },
      { name: 'headcount', label: '招录人数', type: 'number' },
      { name: 'regPeriod', label: '报名时间', type: 'string' },
      { name: 'regMethod', label: '报名方式', type: 'string' },
      { name: 'examTime', label: '考试时间', type: 'date' },
      { name: 'noticeType', label: '公告类型', type: 'string', required: true, description: '招聘公告/成绩公示/面试公告/体检通知/拟录用公示' },
    ],
    categories: [
      { code: 'gwyl', label: '公务员招录' },
      { code: 'syjl', label: '事业单位招聘' },
      { code: 'gqzp', label: '国企招聘' },
      { code: 'bqwy', label: '编外聘用' },
      { code: 'qt', label: '其他' },
    ],
  },
  personnel: {
    id: 'personnel',
    name: '人事公示',
    description: '干部任免、考核表彰、晋升公示等人事信息',
    fields: [
      { name: 'subject', label: '公示对象', type: 'string', required: true },
      { name: 'subjectOrg', label: '公示对象单位', type: 'string' },
      { name: 'publicPeriod', label: '公示期限', type: 'string' },
      { name: 'feedback', label: '反馈渠道', type: 'string' },
    ],
    categories: [
      { code: 'gbrm', label: '干部任免' },
      { code: 'khbs', label: '考核表彰' },
      { code: 'jsgz', label: '晋升公示' },
      { code: 'qt', label: '其他' },
    ],
  },
};

export const GOV_SCENARIO_LIST: GovScenario[] = Object.values(GOV_SCENARIOS);

/** 场景 id 白名单校验 */
export function isGovScenarioId(id: unknown): id is GovScenarioId {
  return typeof id === 'string' && id in GOV_SCENARIOS;
}

export function getGovScenario(id: unknown): GovScenario | undefined {
  return isGovScenarioId(id) ? GOV_SCENARIOS[id] : undefined;
}

/** 场景完整字段列表（公共核 + 场景扩展） */
export function getGovScenarioFields(id: GovScenarioId): GovField[] {
  return [...GOV_COMMON_FIELDS, ...GOV_SCENARIOS[id].fields];
}

/** 场景 required 字段列表（质检空值率统计口径） */
export function getGovScenarioRequiredFields(id: GovScenarioId): GovField[] {
  return getGovScenarioFields(id).filter((f) => f.required);
}
