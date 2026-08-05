/**
 * Actor 领域服务
 *
 * 职责：Actor CRUD / 版本管理 / 构建 / 工作区
 */

import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq, and, desc, count, sql } from 'drizzle-orm';

import {
  apifyActorTable, apifyActorVersionTable, apifyRunTable,
} from '../database/schema';
import { uid, now, safeJson } from '../common/utils';
import { WorkspaceService } from '../workspace/workspace.service';
import { AuditService } from '../audit/audit.service';


// ==================== 类型定义 ====================

export interface AuthUser { userId: string; role: string; username?: string; }
export interface UserFilter { userId: string; role: string; }

export interface ActorResult {
  id: string; name: string; description: string; tags: string[];
  category: string; icon: string; inputSchema: Record<string, unknown>;
  datasetSchema?: Record<string, unknown>; outputSchema?: Record<string, unknown>;
  runConfig: any; sourceType: string; sourceCode: string; httpTemplate: any;
  status: string; version: number; defaultDatasetId: string; defaultKvStoreId: string;
  defaultRequestQueueId: string; isPublic: boolean; totalRuns: number;
  lastRunAt: string; lastRunStatus: string; createdBy: string; createdAt: string; updatedAt: string;
}

export type CreateActorInput = Partial<Omit<ActorResult, 'id' | 'createdAt' | 'updatedAt'>> & { id?: string; name?: string };
export type UpdateActorInput = Partial<Omit<ActorResult, 'id' | 'createdAt' | 'updatedAt'>>;

export interface VersionResult { id: number; actor_id: string; version: number; source_code: string | null; input_schema: string | null; run_config: string | null; http_template: string | null; change_note: string | null; created_at: string; }

const DEFAULT_RUN_CONFIG = { timeoutSec: 300, maxRetries: 3, retryIntervalMs: 5000, maxConcurrency: 1, memoryLimitMb: 512 };

@Injectable()
export class ActorService {
  private readonly logger = new Logger(ActorService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly workspaceService: WorkspaceService,
    private readonly auditService: AuditService,
  ) {}

  static ACTOR_TEMPLATES: any[] = [
    {
      id: 'generic-crawlee-scraper',
      name: 'Crawlee 爬虫',
      description: '使用 Crawlee 框架构建网页爬虫。自动管理请求队列和并发控制，支持多页面采集、数据提取、断点续采。',
      icon: 'ClusterOutlined',
      category: 'scraper',
      sourceType: 'crawlee',
      sourceCode: 'import { Actor, Dataset } from \'apify\';\nimport { CheerioCrawler } from \'crawlee\';\n\nawait Actor.main(async () => {\n  const input = (await Actor.getInput()) || {};\n  const startUrls = input.startUrls || [\'https://example.com\'];\n  const crawler = new CheerioCrawler({\n    maxRequestsPerCrawl: input.maxRequests || 10,\n    async requestHandler({ request, $, log }) {\n      const title = $(\'title\').text();\n      await Dataset.pushData({ url: request.url, title });\n    },\n  });\n  await crawler.run(startUrls);\n  await Actor.setValue(\'OUTPUT\', { success: true });\n});',
      inputSchema: {
        title: 'Crawlee 爬虫配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          startUrls: {
            title: '起始 URL',
            type: 'array',
            description: '爬虫开始的 URL 列表',
            items: { type: 'string', default: 'https://example.com' },
            default: ['https://example.com'],
          },
          maxRequests: {
            title: '最大请求数',
            type: 'integer',
            default: 10,
            minimum: 1,
            maximum: 1000,
          },
        },
        required: ['startUrls'],
      },
      httpTemplate: {
        mode: 'crawlee',
        method: 'GET',
        timeoutSec: 60,
        retryCount: 3,
        authType: 'none',
        responseFormat: 'json',
        paginationEnabled: false,
        maxPages: 1,
        maxItems: 100,
        requestDelayMs: 1000,
        saveRaw: false,
        headers: [],
      },
      runConfig: {
        timeoutSec: 600,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 1,
        memoryLimitMb: 512,
      },
      status: 'active',
      isPublic: true,
    },
    {
      id: 'eastmoney-report-scraper',
      name: '东方财富报表采集器',
      description: '配置驱动的东方财富 datacenter 报表采集器。通过 reportName 指定报表（如 RPT_BOND_CB_LIST 可转债、RPT_IPO_INFOALLNEW IPO、RPT_F10 系列等 20+ 个接口），支持筛选条件、分页采集。',
      icon: 'DatabaseOutlined',
      category: 'finance',
      sourceType: 'script',
      sourceCode: [
        "import { Actor, Dataset, log } from 'apify';",
        '',
        "const BASE_URL = 'https://datacenter-web.eastmoney.com/api/data/v1/get';",
        '',
        'function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }',
        '',
        'await Actor.main(async () => {',
        '  const input = (await Actor.getInput()) || {};',
        "  const reportName = input.reportName;",
        "  if (!reportName) throw new Error('缺少 reportName 参数');",
        "  const filters = { ...(input.filters || {}) };",
        "  const pageSize = input.pageSize || 100;",
        "  const maxPages = input.maxPages || 10;",
        "  const maxItems = input.maxItems || 5000;",
        "  const incremental = !!input.incremental;",
        "  const stateField = input.stateField || '';",
        '',
        "  log.info(`开始采集东方财富报表: ${reportName}`);",
        '',
        '  // 增量采集：从持久化 state 读取上次最大标记值，只采新增数据',
        '  let lastValue = \'\';',
        '  if (incremental && stateField) {',
        '    const state = await Actor.getState();',
        "    lastValue = state?.lastValue || state?.value?.lastValue || '';",
        '    if (lastValue) {',
        "      const existing = filters.filter || '';",
        "      const incFilter = `(${stateField}>'${lastValue}')`;",
        "      filters.filter = existing ? `${existing} AND ${incFilter}` : incFilter;",
        "      log.info(`增量模式: ${stateField} > ${lastValue}`);",
        '    } else {',
        "      log.info('增量模式: 首次运行，全量采集');",
        '    }',
        '  }',
        '',
        '  let page = 1;',
        '  let totalPages = Infinity;',
        '  let items = 0;',
        '  let maxVal = lastValue;',
        '',
        '  while (page <= maxPages && page <= totalPages && items < maxItems) {',
        '    const url = new URL(BASE_URL);',
        "    url.searchParams.set('pageSize', String(pageSize));",
        "    url.searchParams.set('pageNumber', String(page));",
        "    url.searchParams.set('reportName', reportName);",
        "    url.searchParams.set('columns', 'ALL');",
        "    url.searchParams.set('source', 'WEB');",
        "    url.searchParams.set('client', 'PC');",
        '    for (const [k, v] of Object.entries(filters)) {',
        "      if (v != null && v !== '') url.searchParams.set(k, String(v));",
        '    }',
        '',
        '    const res = await fetch(url);',
        '    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);',
        '    const json = await res.json();',
        '    const rows = json?.result?.data || [];',
        '    totalPages = json?.result?.pages ?? totalPages;',
        '',
        '    for (const row of rows) {',
        '      if (items >= maxItems) break;',
        '      await Dataset.pushData({ ...row, _reportName: reportName });',
        '      if (incremental && stateField && row[stateField]) {',
        '        const v = String(row[stateField]);',
        '        if (v > maxVal) maxVal = v;',
        '      }',
        '      items++;',
        '    }',
        '',
        "    log.info(`第 ${page} 页: ${rows.length} 条, 累计 ${items} 条`);",
        '    page++;',
        '    await sleep(input.delayMs || 500);',
        '  }',
        '',
        '  // 更新增量标记，下次运行只采更新的数据',
        '  if (incremental && stateField && maxVal && maxVal !== lastValue) {',
        '    const state = await Actor.getState();',
        '    if (typeof state?.update === \'function\') {',
        '      await state.update({ lastValue: maxVal });',
        '    } else {',
        '      state.lastValue = maxVal;',
        '      await Actor.setState(state);',
        '    }',
        "    log.info(`增量标记更新: ${stateField} = ${maxVal}`);",
        '  }',
        '',
        "  log.info(`采集完成: ${reportName} 报表, ${items} 条数据`);",
        "  await Actor.setValue('OUTPUT', { reportName, items, incremental, lastValue: maxVal });",
        '});',
      ].join('\n'),
      inputSchema: {
        title: '东方财富报表采集配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          reportName: {
            title: '报表名称',
            type: 'string',
            description: '东方财富 datacenter 报表名，如 RPT_BOND_CB_LIST(可转债)、RPT_IPO_INFOALLNEW(IPO)、RPT_ECONOMY_CPI(CPI)、RPTA_WEB_ZQTZMX(资金流向)',
            default: 'RPT_BOND_CB_LIST',
          },
          filters: {
            title: '筛选条件',
            type: 'object',
            description: '报表过滤参数，如 {"filter": "(SECURITY_CODE=\\"123456\\")"}',
            default: {},
          },
          pageSize: {
            title: '页大小',
            type: 'integer',
            default: 100,
            minimum: 1,
            maximum: 500,
          },
          maxPages: {
            title: '最大页数',
            type: 'integer',
            default: 10,
            minimum: 1,
            maximum: 100,
          },
          maxItems: {
            title: '最大条数',
            type: 'integer',
            default: 5000,
            minimum: 1,
            maximum: 100000,
          },
          delayMs: {
            title: '请求间隔(毫秒)',
            type: 'integer',
            default: 500,
            minimum: 0,
            maximum: 10000,
          },
          incremental: {
            title: '增量采集',
            type: 'boolean',
            description: '开启后只采集上次标记之后的新数据（需配置 stateField）',
            default: false,
          },
          stateField: {
            title: '增量标记字段',
            type: 'string',
            description: '用于判断新增的时间/序号字段名，如 REPORT_DATE、UPDATE_DATE。开启增量时必填',
            default: '',
          },
        },
        required: ['reportName'],
      },
      runConfig: {
        timeoutSec: 600,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 1,
        memoryLimitMb: 256,
      },
      status: 'active',
      isPublic: true,
    },
    {
      id: 'choice-report-scraper',
      name: 'Choice 报表采集器',
      description: '东方财富 Choice 报表采集器。通过 reportName 指定报表（RPT_F9_FUND_DIVIDEND 基金分红、RPT_LITIGATION_ARBITRATION_BSINFO 诉讼仲裁、RPT_STOCK_FINANCE_SALARYPAYABLE 薪酬等 13+ 个接口），支持筛选、分页采集。',
      icon: 'FileSearchOutlined',
      category: 'finance',
      sourceType: 'script',
      sourceCode: [
        "import { Actor, Dataset, log } from 'apify';",
        '',
        "const BASE_URL = 'https://datacenter-choice.eastmoney.com/api/data/v1/get';",
        '',
        'function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }',
        '',
        'await Actor.main(async () => {',
        "  const input = (await Actor.getInput());",
        "  const reportName = input.reportName;",
        "  if (!reportName) throw new Error('缺少 reportName 参数');",
        "  const filters = { ...(input.filters || {}) };",
        "  const pageSize = input.pageSize || 100;",
        "  const maxPages = input.maxPages || 10;",
        "  const maxItems = input.maxItems || 5000;",
        "  const incremental = !!input.incremental;",
        "  const stateField = input.stateField || '';",
        '',
        "  log.info(`开始采集 Choice 报表: ${reportName}`);",
        '',
        '  // 增量采集：从持久化 state 读取上次最大标记值，只采新增数据',
        '  let lastValue = \'\';',
        '  if (incremental && stateField) {',
        '    const state = await Actor.getState();',
        "    lastValue = state?.lastValue || state?.value?.lastValue || '';",
        '    if (lastValue) {',
        "      const existing = filters.filter || '';",
        "      const incFilter = `(${stateField}>'${lastValue}')`;",
        "      filters.filter = existing ? `${existing} AND ${incFilter}` : incFilter;",
        "      log.info(`增量模式: ${stateField} > ${lastValue}`);",
        '    } else {',
        "      log.info('增量模式: 首次运行，全量采集');",
        '    }',
        '  }',
        '',
        '  let page = 1;',
        '  let totalPages = Infinity;',
        '  let items = 0;',
        '  let maxVal = lastValue;',
        '',
        '  while (page <= maxPages && page <= totalPages && items < maxItems) {',
        '    const url = new URL(BASE_URL);',
        "    url.searchParams.set('pageSize', String(pageSize));",
        "    url.searchParams.set('pageNumber', String(page));",
        "    url.searchParams.set('reportName', reportName);",
        "    url.searchParams.set('columns', 'ALL');",
        "    url.searchParams.set('source', 'CHOICE');",
        "    url.searchParams.set('client', 'SW');",
        '    for (const [k, v] of Object.entries(filters)) {',
        "      if (v != null && v !== '') url.searchParams.set(k, String(v));",
        '    }',
        '',
        '    const res = await fetch(url);',
        '    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);',
        '    const json = await res.json();',
        '    const rows = json?.result?.data || [];',
        '    totalPages = json?.result?.pages ?? totalPages;',
        '',
        '    for (const row of rows) {',
        '      if (items >= maxItems) break;',
        '      await Dataset.pushData({ ...row, _reportName: reportName });',
        '      if (incremental && stateField && row[stateField]) {',
        '        const v = String(row[stateField]);',
        '        if (v > maxVal) maxVal = v;',
        '      }',
        '      items++;',
        '    }',
        '',
        "    log.info(`第 ${page} 页: ${rows.length} 条, 累计 ${items} 条`);",
        '    page++;',
        '    await sleep(input.delayMs || 500);',
        '  }',
        '',
        '  // 更新增量标记，下次运行只采更新的数据',
        '  if (incremental && stateField && maxVal && maxVal !== lastValue) {',
        '    const state = await Actor.getState();',
        '    if (typeof state?.update === \'function\') {',
        '      await state.update({ lastValue: maxVal });',
        '    } else {',
        '      state.lastValue = maxVal;',
        '      await Actor.setState(state);',
        '    }',
        "    log.info(`增量标记更新: ${stateField} = ${maxVal}`);",
        '  }',
        '',
        "  log.info(`采集完成: ${reportName} 报表, ${items} 条数据`);",
        "  await Actor.setValue('OUTPUT', { reportName, items, incremental, lastValue: maxVal });",
        '});',
      ].join('\n'),
      inputSchema: {
        title: 'Choice 报表采集配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          reportName: {
            title: '报表名称',
            type: 'string',
            description: 'Choice datacenter 报表名，如 RPT_F9_FUND_DIVIDEND(基金分红)、RPT_LITIGATION_ARBITRATION_BSINFO(诉讼仲裁)、RPT_STOCK_GOVSUBSIDY_STATISTICS(政府补贴)',
            default: 'RPT_F9_FUND_DIVIDEND',
          },
          filters: {
            title: '筛选条件',
            type: 'object',
            description: '报表过滤参数，如 {"filter": "(REPORT_DATE=\'2025-12-31\')"}',
            default: {},
          },
          pageSize: {
            title: '页大小',
            type: 'integer',
            default: 100,
            minimum: 1,
            maximum: 500,
          },
          maxPages: {
            title: '最大页数',
            type: 'integer',
            default: 10,
            minimum: 1,
            maximum: 100,
          },
          maxItems: {
            title: '最大条数',
            type: 'integer',
            default: 5000,
            minimum: 1,
            maximum: 100000,
          },
          delayMs: {
            title: '请求间隔(毫秒)',
            type: 'integer',
            default: 500,
            minimum: 0,
            maximum: 10000,
          },
          incremental: {
            title: '增量采集',
            type: 'boolean',
            description: '开启后只采集上次标记之后的新数据（需配置 stateField）',
            default: false,
          },
          stateField: {
            title: '增量标记字段',
            type: 'string',
            description: '用于判断新增的时间/序号字段名，如 REPORT_DATE、UPDATE_DATE。开启增量时必填',
            default: '',
          },
        },
        required: ['reportName'],
      },
      runConfig: {
        timeoutSec: 600,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 1,
        memoryLimitMb: 256,
      },
      status: 'active',
      isPublic: true,
    },
    {
      id: 'amac-private-fund-scraper',
      name: '基金业协会私募基金采集器',
      description: '中国证券投资基金业协会 (amac.org.cn) 私募基金公示数据采集器。支持私募基金列表(pofFund)、管理人列表(queryManagerList)，按页采集。',
      icon: 'FundOutlined',
      category: 'finance',
      sourceType: 'script',
      sourceCode: [
        "import { Actor, Dataset, log } from 'apify';",
        '',
        'function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }',
        '',
        'async function postFetch(url, params, body) {',
        '  const u = new URL(url);',
        '  for (const [k, v] of Object.entries(params)) u.searchParams.append(k, String(v));',
        '  const res = await fetch(u, {',
        "    method: 'POST',",
        "    headers: { 'content-type': 'application/json' },",
        '    body: JSON.stringify(body || {}),',
        '  });',
        '  if (!res.ok) throw new Error(`HTTP ${res.status}`);',
        '  return res.json();',
        '}',
        '',
        'await Actor.main(async () => {',
        "  const input = (await Actor.getInput());",
        "  const action = input.action || 'fund';",
        "  const pageSize = input.pageSize || 100;",
        "  const maxPages = input.maxPages || 10;",
        "  const maxItems = input.maxItems || 5000;",
        '',
        "  const endpoint = action === 'manager'",
        "    ? { url: 'https://gs.amac.org.cn/amac-infodisc/api/pof/manager/query', name: '管理人' }",
        "    : { url: 'https://gs.amac.org.cn/amac-infodisc/api/pof/fund', name: '私募基金' };",
        '',
        "  log.info(`开始采集基金业协会: ${endpoint.name}`);",
        '',
        '  let page = 1;',
        '  let totalPages = Infinity;',
        '  let items = 0;',
        '',
        '  while (page <= maxPages && page <= totalPages && items < maxItems) {',
        '    const res = await postFetch(endpoint.url, { page, size: pageSize }, {});',
        '    const rows = res.content || [];',
        '    totalPages = res.totalPages ?? totalPages;',
        '',
        '    for (const row of rows) {',
        '      if (items >= maxItems) break;',
        "      await Dataset.pushData({ ...row, _source: 'amac', _type: action });",
        '      items++;',
        '    }',
        '',
        "    log.info(`第 ${page} 页: ${rows.length} 条, 累计 ${items} 条`);",
        '    page++;',
        '    await sleep(input.delayMs || 800);',
        '  }',
        '',
        "  log.info(`采集完成: ${items} 条数据`);",
        '});',
      ].join('\n'),
      inputSchema: {
        title: '基金业协会采集配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          action: {
            title: '采集类型',
            type: 'string',
            enum: ['fund', 'manager'],
            enumNames: ['私募基金', '管理人'],
            default: 'fund',
          },
          pageSize: {
            title: '页大小',
            type: 'integer',
            default: 100,
            minimum: 1,
            maximum: 500,
          },
          maxPages: {
            title: '最大页数',
            type: 'integer',
            default: 10,
            minimum: 1,
            maximum: 100,
          },
          maxItems: {
            title: '最大条数',
            type: 'integer',
            default: 5000,
            minimum: 1,
            maximum: 100000,
          },
          delayMs: {
            title: '请求间隔(毫秒)',
            type: 'integer',
            default: 800,
            minimum: 100,
            maximum: 10000,
          },
        },
      },
      runConfig: {
        timeoutSec: 600,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 1,
        memoryLimitMb: 256,
      },
      status: 'active',
      isPublic: true,
    },
    {
      id: 'kpl-limit-up-scraper',
      name: '开盘啦涨停复盘采集器',
      description: '开盘啦 (longhuvip) 涨停复盘数据采集器。支持涨停池(HisLimitResumption)、龙虎榜(LongHuBang)等接口，按日期采集。',
      icon: 'BarChartOutlined',
      category: 'finance',
      sourceType: 'script',
      sourceCode: [
        "import { Actor, Dataset, log } from 'apify';",
        '',
        "const API_URL = 'https://apphis.longhuvip.com/w1/api/index.php';",
        '',
        'function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }',
        '',
        'async function fetchKpl(params) {',
        '  const body = new URLSearchParams(params).toString();',
        '  const res = await fetch(API_URL, {',
        "    method: 'POST',",
        "    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },",
        '    body,',
        '  });',
        '  if (!res.ok) throw new Error(`HTTP ${res.status}`);',
        '  return res.json();',
        '}',
        '',
        'await Actor.main(async () => {',
        "  const input = (await Actor.getInput());",
        "  let date = input.date;",
        "  const action = input.action || 'limit_up';",
        '',
        '  // 增量采集：未指定日期时，从上次采集日期的次日开始（或默认最近 7 天）',
        '  if (!date) {',
        '    const state = await Actor.getState();',
        "    const lastDate = state?.lastDate || state?.value?.lastDate || '';",
        '    if (lastDate) {',
        '      const d = new Date(lastDate);',
        '      d.setDate(d.getDate() + 1);',
        '      date = d.toISOString().slice(0, 10);',
        "      log.info(`增量模式: 从 ${date} 开始（上次采集 ${lastDate}）`);",
        '    } else {',
        '      const d = new Date();',
        '      d.setDate(d.getDate() - 7);',
        '      date = d.toISOString().slice(0, 10);',
        "      log.info('增量模式: 首次运行，采集最近 7 天');",
        '    }',
        '  }',
        '',
        "  log.info(`开盘啦采集启动: ${action} @ ${date}`);",
        '',
        "  if (action === 'limit_up') {",
        '    const res = await fetchKpl({',
        "      a: 'GetPlateInfo_w38', st: '100', c: 'HisLimitResumption',",
        "      Index: '0', Date: date,",
        '    });',
        '    const list = res.list || [];',
        "  log.info(`涨停池: ${list.length} 个板块`);",
        '    for (const item of list) {',
        "      await Dataset.pushData({ ...item, date: res.date || date, type: 'limit_up_plate' });",
        '      const stocks = item.StockList || [];',
        '      for (const stock of stocks) {',
        "        await Dataset.pushData({ stock, plateName: item.title || '', date: res.date || date, type: 'limit_up_stock' });",
        '      }',
        '      await sleep(input.delayMs || 300);',
        '    }',
        "  } else if (action === 'lhb') {",
        '    const res = await fetchKpl({',
        "      a: 'GetStockList', st: '500', c: 'LongHuBang',",
        "      Date: date,",
        '    });',
        '    const list = res.list || [];',
        "    log.info(`龙虎榜: ${list.length} 条`);",
        '    for (const item of list) {',
        "      await Dataset.pushData({ ...item, date: res.date || date, type: 'lhb' });",
        '    }',
        '  } else {',
        "    throw new Error('未知 action: ' + action + ' (支持 limit_up / lhb)');",
        '  }',
        '',
        '  // 更新增量标记：记录本次采集的日期',
        '  const state = await Actor.getState();',
        '  if (typeof state?.update === \'function\') {',
        '    await state.update({ lastDate: date });',
        '  } else {',
        '    state.lastDate = date;',
        '    await Actor.setState(state);',
        '  }',
        '',
        "  log.info('采集完成');",
        '});',
      ].join('\n'),
      inputSchema: {
        title: '开盘啦采集配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          date: {
            title: '交易日',
            type: 'string',
            description: '采集日期，格式 YYYY-MM-DD',
            default: '',
          },
          action: {
            title: '采集类型',
            type: 'string',
            enum: ['limit_up', 'lhb'],
            enumNames: ['涨停复盘', '龙虎榜'],
            default: 'limit_up',
          },
          delayMs: {
            title: '请求间隔(毫秒)',
            type: 'integer',
            default: 300,
            minimum: 0,
            maximum: 10000,
          },
        },
        required: ['date'],
      },
      runConfig: {
        timeoutSec: 600,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 1,
        memoryLimitMb: 256,
      },
      status: 'active',
      isPublic: true,
    },
    {
      id: 'site-crawler',
      name: '整站采集器',
      description: '整站采集（mode: site）。自动发现站点内链接（frontier 队列）、遵守 robots.txt、支持 sitemap 种子、增量重抓、快照留存与离线解析。配置驱动，无需写代码。',
      icon: 'GlobalOutlined',
      category: 'site',
      sourceType: 'html',
      sourceCode: '',
      httpTemplate: {
        mode: 'site',
        site: {
          startUrls: [],
          allowedDomains: [],
          respectRobots: true,
          sitemapUrl: null,
          perHostDelayMs: 800,
          maxConcurrency: 5,
          maxPagesPerRun: 20000,
          refreshIntervalDays: 7,
          timeoutSec: 3600,
          retry: { maxRetries: 3, statusCodes: [429, 500, 502, 503] },
          snapshot: { keepVersionsPerUrl: 3, maxAgeDays: 180, storeHeaders: true },
          browser: null,
          proxyUrls: [],
        },
      },
      inputSchema: {
        title: '整站采集运行配置',
        type: 'object',
        schemaVersion: 1,
        properties: {
          mode: {
            title: '运行模式',
            type: 'string',
            enum: ['incremental', 'full', 'crawl', 'parse'],
            enumNames: ['增量采集+解析', '全量重置重采', '仅采集', '仅解析(改版重放)'],
            default: 'incremental',
          },
          full: {
            title: '全量重放解析',
            type: 'boolean',
            description: 'true 时解析阶段重放全部历史快照（站点改版后使用）',
            default: false,
          },
        },
      },
      runConfig: {
        timeoutSec: 7200,
        maxRetries: 3,
        retryIntervalMs: 5000,
        maxConcurrency: 5,
        memoryLimitMb: 512,
      },
      status: 'active',
      isPublic: true,
    },
  ];

  // ==================== CRUD ====================

  async getActorList(filter?: { status?: string; category?: string; search?: string; offset?: number; limit?: number; userFilter?: UserFilter }): Promise<ActorResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyActorTable).$dynamic();
    const conditions: any[] = [];
    if (filter?.status) conditions.push(eq(apifyActorTable.status, filter.status));
    if (filter?.category) conditions.push(eq(apifyActorTable.category, filter.category));
    if (filter?.search) conditions.push(sql`(LOWER(name) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(description) LIKE ${`%${filter.search.toLowerCase()}%`})`);
    if (conditions.length > 0) query = query.where(and(...conditions));
    query = query.orderBy(desc(apifyActorTable.updated_at));
    if (filter?.limit) query = query.limit(filter.limit).offset(filter?.offset ?? 0);
    const rows = await query.execute();

    // 总运行数以 apify_run 实时聚合为准（计数器 total_runs 会因删除/历史数据漂移）
    const counts = await drizzle
      .select({ actorId: apifyRunTable.actor_id, cnt: count() })
      .from(apifyRunTable)
      .groupBy(apifyRunTable.actor_id)
      .execute();
    const countMap = new Map(counts.map(c => [c.actorId, Number(c.cnt)]));

    return rows.map((r) => this.mapActor(r, countMap.get(r.id) ?? 0));
  }

  async getActorCount(filter?: { search?: string; userFilter?: UserFilter }): Promise<number> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (filter?.search) conditions.push(sql`(LOWER(name) LIKE ${`%${filter.search.toLowerCase()}%`} OR LOWER(description) LIKE ${`%${filter.search.toLowerCase()}%`})`);
    let query = drizzle.select({ count: count() }).from(apifyActorTable).$dynamic();
    if (conditions.length > 0) query = query.where(and(...conditions));
    const result = await query.execute();
    return result[0]?.count ?? 0;
  }

  async getActorById(id: string, userFilter?: UserFilter): Promise<ActorResult | null> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle.select().from(apifyActorTable).where(eq(apifyActorTable.id, id)).execute();
    if (!rows[0]) return null;
    // 详情同样返回实时聚合的运行数
    const [countRow] = await drizzle
      .select({ cnt: count() })
      .from(apifyRunTable)
      .where(eq(apifyRunTable.actor_id, id))
      .execute();
    return this.mapActor(rows[0], Number(countRow?.cnt) ?? 0);
  }

  async createActor(data: CreateActorInput, userId?: string): Promise<ActorResult> {
    const drizzle = await this.db.getDb();
    const id = data.id ?? uid();
    const ts = now();
    void this.auditService.record({
      actor: userId || 'system',
      action: 'create',
      entityType: 'actor',
      entityId: id,
      detail: { name: data.name || '' },
    });
    await drizzle.insert(apifyActorTable).values({
      id, name: data.name ?? '', description: data.description ?? '',
      tags: data.tags ? JSON.stringify(data.tags) : '[]', category: data.category ?? 'custom', icon: data.icon ?? '',
      input_schema: data.inputSchema ? JSON.stringify(data.inputSchema) : '{}',
      dataset_schema: data.datasetSchema ? JSON.stringify(data.datasetSchema) : '{}',
      output_schema: data.outputSchema ? JSON.stringify(data.outputSchema) : '{}',
      run_config: data.runConfig ? JSON.stringify(data.runConfig) : JSON.stringify(DEFAULT_RUN_CONFIG),
      source_type: data.sourceType ?? 'script',
      // source_code 字段不再使用，源码以 data/actors/<id>/ 文件系统为准
      http_template: data.httpTemplate ? JSON.stringify(data.httpTemplate) : '{}',
      status: data.status ?? 'draft', version: data.version ?? 1,
      default_dataset_id: data.defaultDatasetId ?? '', default_kv_store_id: data.defaultKvStoreId ?? '',
      default_request_queue_id: data.defaultRequestQueueId ?? '',
      is_public: data.isPublic ? 1 : 0, total_runs: data.totalRuns ?? 0,
      last_run_at: data.lastRunAt ?? '', last_run_status: data.lastRunStatus ?? '',
      created_by: data.createdBy ?? userId ?? '', created_at: ts, updated_at: ts,
    }).execute();

    // 初始化文件工作区（创建目录 + 模板 main.js + SDK）
    await this.workspaceService.initActorWorkspace(id, data.name || '', data.inputSchema).catch((err: any) => {
      this.logger.warn(`Actor 工作区初始化失败: id=${id}, ${err?.message ?? ''}`);
    });

    return (await this.getActorById(id))!;
  }

  async updateActor(id: string, data: UpdateActorInput, userFilter?: UserFilter): Promise<ActorResult | null> {
    const drizzle = await this.db.getDb();
    if (userFilter) { const current = await this.getActorById(id, userFilter); if (!current) return null; }
    const values: Record<string, unknown> = { updated_at: now() };
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;
    if (data.tags !== undefined) values.tags = JSON.stringify(data.tags);
    if (data.category !== undefined) values.category = data.category;
    if (data.icon !== undefined) values.icon = data.icon;
    if (data.inputSchema !== undefined) values.input_schema = JSON.stringify(data.inputSchema);
    if (data.datasetSchema !== undefined) values.dataset_schema = JSON.stringify(data.datasetSchema);
    if (data.outputSchema !== undefined) values.output_schema = JSON.stringify(data.outputSchema);
    if (data.runConfig !== undefined) values.run_config = JSON.stringify(data.runConfig);
    if (data.sourceType !== undefined) values.source_type = data.sourceType;
    // source_code 不再写入数据库，源码以文件系统为准
    if (data.httpTemplate !== undefined) values.http_template = JSON.stringify(data.httpTemplate);
    if (data.status !== undefined) values.status = data.status;
    if (data.version !== undefined) values.version = data.version;
    if (data.defaultDatasetId !== undefined) values.default_dataset_id = data.defaultDatasetId;
    if (data.defaultKvStoreId !== undefined) values.default_kv_store_id = data.defaultKvStoreId;
    if (data.defaultRequestQueueId !== undefined) values.default_request_queue_id = data.defaultRequestQueueId;
    if (data.isPublic !== undefined) values.is_public = data.isPublic ? 1 : 0;
    if (data.createdBy !== undefined) values.created_by = data.createdBy;

    // 配置变更（非源码）时创建版本快照
    const hasConfigChange = data.inputSchema !== undefined || data.runConfig !== undefined || data.httpTemplate !== undefined;
    if (hasConfigChange) {
      const current = await this.getActorById(id);
      if (current) {
        const newVersion = (current.version || 0) + 1;
        values.version = newVersion;
        await drizzle.insert(apifyActorVersionTable).values({
          actor_id: id, version: newVersion,
          source_code: '',  // 源码以文件系统为准
          input_schema: JSON.stringify(data.inputSchema !== undefined ? data.inputSchema : current.inputSchema || {}),
          run_config: JSON.stringify(data.runConfig !== undefined ? data.runConfig : current.runConfig || {}),
          http_template: JSON.stringify(data.httpTemplate !== undefined ? data.httpTemplate : current.httpTemplate || {}),
          change_note: '配置更新', created_at: now(),
        }).execute().catch((err: any) => { this.logger.warn(`版本快照保存失败: actorId=${id}, ${err?.message ?? ''}`); });
      }
    }
    await drizzle.update(apifyActorTable).set(values).where(eq(apifyActorTable.id, id)).execute();
    return this.getActorById(id);
  }

  async deleteActor(id: string, userFilter?: UserFilter): Promise<boolean> {
    const drizzle = await this.db.getDb();
    if (userFilter) { const current = await this.getActorById(id, userFilter); if (!current) return false; }
    const doomed = await this.getActorById(id);
    await drizzle.delete(apifyActorTable).where(eq(apifyActorTable.id, id)).execute();
    void this.auditService.record({
      actor: userFilter?.userId || 'system',
      action: 'delete',
      entityType: 'actor',
      entityId: id,
      detail: { name: doomed?.name || '' },
    });
    // 删除文件工作区
    this.workspaceService.cleanupWorkspace(id).catch((err: any) => {
      this.logger.warn(`工作区清理失败: actorId=${id}, ${err?.message ?? ''}`);
    });
    return true;
  }

  // ==================== Versions ====================

  async getActorVersions(id: string, opts?: { offset?: number; limit?: number }): Promise<VersionResult[]> {
    const drizzle = await this.db.getDb();
    let query = drizzle.select().from(apifyActorVersionTable).where(eq(apifyActorVersionTable.actor_id, id)).orderBy(desc(apifyActorVersionTable.version)).$dynamic();
    if (opts?.limit) query = query.limit(opts.limit).offset(opts?.offset ?? 0);
    return query.execute();
  }

  async getActorVersionCount(id: string): Promise<number> {
    const drizzle = await this.db.getDb();
    const result = await drizzle
      .select({ count: count() })
      .from(apifyActorVersionTable)
      .where(eq(apifyActorVersionTable.actor_id, id))
      .execute();
    return result[0]?.count ?? 0;
  }

  async rollbackActorVersion(id: string, version: number): Promise<ActorResult | null> {
    const drizzle = await this.db.getDb();
    const versions = await drizzle.select().from(apifyActorVersionTable).where(and(eq(apifyActorVersionTable.actor_id, id), eq(apifyActorVersionTable.version, version))).execute();
    if (versions.length === 0) return null;
    const v = versions[0];
    // 回滚配置（源码以文件系统为准，不回滚）
    return this.updateActor(id, { inputSchema: safeJson(v.input_schema, {}), runConfig: safeJson(v.run_config, {}), httpTemplate: safeJson(v.http_template, {}) });
  }

  async deleteActorVersion(id: string, version: number): Promise<boolean> {
    const drizzle = await this.db.getDb();
    await drizzle.delete(apifyActorVersionTable).where(and(eq(apifyActorVersionTable.actor_id, id), eq(apifyActorVersionTable.version, version))).execute();
    return true;
  }

  // ==================== Build ====================

  async buildActor(id: string, opts?: any): Promise<any> {
    this.logger.log(`构建 Actor: ${id}`);
    const actor = await this.getActorById(id);
    if (!actor) throw new NotFoundException('Actor 不存在');

    // 从文件系统读取源码
    const sourceCode = await this.workspaceService.readFile(id, 'src/main.js');
    if (!sourceCode) throw new BadRequestException('源代码为空（src/main.js 不存在），无法构建');

    // 确保工作区文件完整
    await this.workspaceService.ensureWorkspace(id);

    const { execSync } = await import('child_process');
    const path = await import('path');
    const root = await this.workspaceService.getWorkspacePath(id);
    let installError: string | undefined;
    const pkgPath = path.join(root, 'package.json');
    try {
      const fs = await import('fs');
      if (fs.existsSync(pkgPath)) {
        this.logger.log(`安装依赖: ${root}`);
        execSync('npm install --production --no-fund --no-audit', { cwd: root, stdio: 'pipe', timeout: 120_000 });
        this.logger.log(`依赖安装完成`);
      }
    } catch (err: any) { installError = `依赖安装失败: ${err.message}`; this.logger.warn(installError); }

    const newVersion = (actor.version || 0) + 1;
    const drizzle = await this.db.getDb();
    const ts = now();
    const changeNote = installError ? `构建完成 (依赖警告: ${installError})` : '构建成功';
    await drizzle.update(apifyActorTable).set({ version: newVersion, status: 'active', updated_at: ts }).where(eq(apifyActorTable.id, id)).execute();
    await drizzle.insert(apifyActorVersionTable).values({
      actor_id: id, version: newVersion,
      source_code: '',  // 源码以文件系统为准
      input_schema: JSON.stringify(actor.inputSchema || {}), run_config: JSON.stringify(actor.runConfig || {}),
      http_template: JSON.stringify(actor.httpTemplate || {}), change_note: changeNote, created_at: ts,
    }).execute().catch((err: any) => { this.logger.warn(`构建版本快照保存失败: actorId=${id}, ${err?.message ?? ''}`); });
    return { success: true, error: installError, version: newVersion, imageName: undefined };
  }

  // ==================== Stats ====================

  async getActorStats(id: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const runs = await drizzle.select().from(apifyRunTable).where(eq(apifyRunTable.actor_id, id)).orderBy(desc(apifyRunTable.created_at)).limit(1).execute();
    return { runs: 0, avgDuration: 0, lastRun: runs[0] ? { status: runs[0].status, createdAt: runs[0].created_at } : null };
  }

  /**
   * @param totalRunsOverride 实时聚合的运行数（优先于表内计数器）
   */
  private mapActor(r: typeof apifyActorTable.$inferSelect, totalRunsOverride?: number): ActorResult {
    return {
      id: r.id, name: r.name ?? '', description: r.description ?? '', tags: safeJson(r.tags, []),
      category: r.category, icon: r.icon ?? '', inputSchema: safeJson(r.input_schema, {}),
      datasetSchema: safeJson(r.dataset_schema, {}), outputSchema: safeJson(r.output_schema, {}),
      runConfig: safeJson(r.run_config, { ...DEFAULT_RUN_CONFIG }), sourceType: r.source_type,
      sourceCode: '',  // 源码以文件系统为准，不再存数据库
      httpTemplate: safeJson(r.http_template, {}), status: r.status,
      version: r.version ?? 1, defaultDatasetId: r.default_dataset_id ?? '', defaultKvStoreId: r.default_kv_store_id ?? '',
      defaultRequestQueueId: r.default_request_queue_id ?? '', isPublic: r.is_public === 1,
      totalRuns: totalRunsOverride ?? r.total_runs ?? 0, lastRunAt: r.last_run_at ?? '', lastRunStatus: r.last_run_status ?? '',
      createdBy: r.created_by ?? '', createdAt: r.created_at ?? '', updatedAt: r.updated_at ?? '',
    };
  }
}
