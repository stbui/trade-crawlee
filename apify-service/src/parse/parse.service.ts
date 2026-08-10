/**
 * 离线解析服务（模块 B）
 *
 * 职责：读取本地快照 → 按解析任务（parseTasks）批量抽取结构化数据 → 幂等写各自 dataset
 * - 纯离线：不发起任何网络请求（重定向/编码全部来自快照元数据）
 * - 幂等：dataset 已有 (dataset_id, hash) 去重；快照 parse_state（每快照 × 每任务）追踪
 * - 全量重放：站点改版后修改规则 → full 模式重放历史快照，零重新抓取
 * - 列表规则产出的详情链接回注 frontier（采集-解析闭环）
 * - 多任务：同一快照可被多个任务各自抽取（任务过滤 urlPattern/categoryPatterns 前置）；
 *   task 'default' 与快照 parse_status 列镜像（旧 UI/API 兼容）
 */
import { Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { apifyRunTable } from '../database/schema';
import { SnapshotService } from '../snapshot/snapshot.service';
import { FrontierService } from '../crawl/frontier.service';
import { CrawlService } from '../crawl/crawl.service';
import { DatasetService } from '../datasets/datasets.service';
import { parseParseRules, matchRule, ParseRule } from './parse-rules';
import { CategoryRule, categorizeUrl, parseCategoryRules } from '../crawl/category';
import { extractFieldsFromHtml, extractAll } from './parsing-core';
import { AttachmentService } from '../attachment/attachment.service';
import { scanHtmlForAttachments } from '../attachment/attachment-scan';
import { TenderIndexService } from '../tender/tender-index.service';
import { detectAnnounceType, announceTypeLabel } from '../tender/announce-type';
import { extractProjectNo } from '../tender/tender-index.service';

/** 解析阶段结果统计 */
export interface ParsePhaseResult {
  total: number;      // 处理快照数
  done: number;       // 抽取成功
  skipped: number;    // 规则不匹配
  failed: number;     // 抽取失败
  newItems: number;   // dataset 新增条目
  duplicateItems: number; // 幂等去重命中
  linksFound: number; // 列表规则发现链接数
}

/** 解析任务配置（来自 httpTemplate.parseTasks） */
export interface ParseTaskConfig {
  id: string;
  name: string;
  description?: string;
  enabled?: boolean;
  /** URL 正则过滤（可选） */
  urlPattern?: string;
  /** 菜单分类前缀过滤（可选，任一前缀命中即通过） */
  categoryPatterns?: string[];
  rules: ParseRule[];
}

/** 从 httpTemplate.parseTasks 解析任务列表（容错 + enabled 过滤 + requestedIds 收窄） */
export function resolveParseTasks(
  raw: unknown,
  requestedIds?: string[],
): { tasks: ParseTaskConfig[]; ignored: string[] } {
  const tasks: ParseTaskConfig[] = [];
  const source = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  for (const t of source) {
    if (!t || typeof t !== 'object') continue;
    const r = t as Record<string, any>;
    if (typeof r.id !== 'string' || !r.id) continue;
    if (r.enabled === false) continue;
    if (seen.has(r.id)) continue; // 重复 id 取首个
    seen.add(r.id);
    const categoryPatterns = Array.isArray(r.categoryPatterns)
      ? r.categoryPatterns.filter((x: unknown): x is string => typeof x === 'string' && !!x)
      : undefined;
    tasks.push({
      id: r.id,
      name: typeof r.name === 'string' && r.name ? r.name : r.id,
      description: typeof r.description === 'string' ? r.description : undefined,
      enabled: true,
      urlPattern: typeof r.urlPattern === 'string' && r.urlPattern ? r.urlPattern : undefined,
      categoryPatterns,
      rules: parseParseRules(r.rules),
    });
  }
  let selected = tasks;
  const ignored: string[] = [];
  if (requestedIds && requestedIds.length) {
    const want = new Set(requestedIds);
    selected = tasks.filter((t) => want.has(t.id));
    for (const id of requestedIds) {
      if (!selected.some((t) => t.id === id)) ignored.push(id);
    }
  }
  return { tasks: selected, ignored };
}

const zeroStats = (): ParsePhaseResult => ({
  total: 0, done: 0, skipped: 0, failed: 0, newItems: 0, duplicateItems: 0, linksFound: 0,
});

@Injectable()
export class ParseService {
  private readonly logger = new Logger(ParseService.name);

  constructor(
    private readonly snapshotService: SnapshotService,
    private readonly frontierService: FrontierService,
    private readonly crawlService: CrawlService,
    private readonly datasetService: DatasetService,
    private readonly attachmentService: AttachmentService,
    private readonly tenderIndexService: TenderIndexService,
    private readonly databaseService: DatabaseService,
  ) {}

  /**
   * 批量解析阶段（多任务编排）：
   * - input.tasks 收窄任务列表；缺省跑全部 enabled 任务
   * - 每个任务独立扫描、独立 dataset、独立统计；task 'default' 与快照 parse_status 列镜像
   * - 展示 dataset（run.dataset_id 单次回写）：default 任务 → results-<crawlerId>，否则第一个任务
   */
  async runParsePhase(
    actor: any,
    runId: string,
    input: any,
    datasetId: string,
  ): Promise<ParsePhaseResult> {
    const categoryRules = parseCategoryRules((actor.httpTemplate || {}).categoryRules);
    const siteConfig = (actor.httpTemplate || {}).site || {};
    const allowedDomains = Array.isArray(siteConfig.allowedDomains) && siteConfig.allowedDomains.length
      ? siteConfig.allowedDomains
      : [];
    const respectRobots = typeof siteConfig.respectRobots === 'boolean' ? siteConfig.respectRobots : true;
    // 附件识别规则（模板预置 / 配置页维护），空 = 不采附件
    const attachmentRules = Array.isArray((actor.httpTemplate || {}).attachmentRules)
      ? ((actor.httpTemplate as any).attachmentRules as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    // 招投标垂直：tender 场景启用公告类型识别/项目编号兜底/索引写入
    const tenderContext = {
      enabled: (actor.httpTemplate || {}).templateId === 'tender',
      region: typeof (actor.httpTemplate || {}).region === 'string' ? (actor.httpTemplate as any).region : '',
    };

    const requested = Array.isArray(input?.tasks)
      ? input.tasks.filter((t: unknown): t is string => typeof t === 'string')
      : typeof input?.tasks === 'string'
        ? [input.tasks]
        : undefined;
    // 兼容兜底：parseTasks 缺失（老 actorJson / 旧调用方）→ 单组 parseRules 合成 default 任务
    let rawTasks = (actor.httpTemplate || {}).parseTasks;
    if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
      const legacyRules = (actor.httpTemplate || {}).parseRules;
      if (Array.isArray(legacyRules) && legacyRules.length) {
        rawTasks = [{ id: 'default', name: '默认解析', rules: legacyRules }];
      }
    }
    const { tasks, ignored } = resolveParseTasks(rawTasks, requested);
    for (const id of ignored) {
      this.logger.warn(`解析任务不存在或未启用，跳过: ${id} (site=${actor.id})`);
    }
    if (!tasks.length) {
      this.logger.log(`无解析任务（或指定任务不存在）: site=${actor.id}, run=${runId}`);
      return zeroStats();
    }

    // 展示 dataset 解析（单次）：default 任务 → results-<crawlerId>（保持 run 详情页联动），
    // 否则第一个任务 → results-<crawlerId>-<taskId>
    const displayTask = tasks.find((t) => t.id === 'default') ?? tasks[0];
    const displayName = displayTask.id === 'default'
      ? `results-${actor.id}`
      : `results-${actor.id}-${displayTask.id}`;
    let displayDatasetId = (await this.datasetService.getDatasetByName(displayName))?.id ?? '';
    if (!displayDatasetId) {
      displayDatasetId = (
        await this.datasetService.createDataset({ name: displayName, actorId: actor.id })
      ).id;
      this.logger.log(`创建解析目标 dataset: ${displayName} (${displayDatasetId})`);
    }
    if (displayDatasetId !== datasetId) {
      this.logger.log(`解析写入展示 dataset: ${displayName}, 而非 run dataset`);
      // 同步 run.dataset_id：展示 dataset 即 run 详情页数据集，重建后必须回写，
      // 否则 run 详情页读旧（可能已删除）dataset 显示空数据
      try {
        const drizzle = await this.databaseService.getDb();
        await drizzle.update(apifyRunTable)
          .set({ dataset_id: displayDatasetId })
          .where(eq(apifyRunTable.id, runId))
          .execute();
      } catch (err: unknown) {
        this.logger.warn(
          `run.dataset_id 回写失败: run=${runId}, ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const aggregate = zeroStats();
    for (const task of tasks) {
      const r = await this.runParseTask(
        actor, runId, input, task, displayDatasetId,
        categoryRules, allowedDomains, respectRobots, attachmentRules, tenderContext,
      );
      aggregate.total += r.total;
      aggregate.done += r.done;
      aggregate.skipped += r.skipped;
      aggregate.failed += r.failed;
      aggregate.newItems += r.newItems;
      aggregate.duplicateItems += r.duplicateItems;
      aggregate.linksFound += r.linksFound;
      this.logger.log(
        `解析任务完成: site=${actor.id}, run=${runId}, task=${task.id}(${task.name}), ` +
          `total=${r.total}, done=${r.done}, skipped=${r.skipped}, failed=${r.failed}, ` +
          `newItems=${r.newItems}, duplicate=${r.duplicateItems}, linksFound=${r.linksFound}`,
      );
    }

    this.logger.log(
      `解析阶段完成: site=${actor.id}, run=${runId}, tasks=${tasks.map((t) => t.id).join(',')}, ` +
        `total=${aggregate.total}, done=${aggregate.done}, skipped=${aggregate.skipped}, ` +
        `failed=${aggregate.failed}, newItems=${aggregate.newItems}, duplicate=${aggregate.duplicateItems}, ` +
        `linksFound=${aggregate.linksFound}`,
    );

    // 附件下载：解析完成后异步触发（不阻塞解析报告；下载 worker 内部幂等防并发）
    if (attachmentRules.length) {
      void this.attachmentService
        .downloadPending(actor.id)
        .catch((err: unknown) =>
          this.logger.warn(
            `附件下载触发失败: site=${actor.id}, ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
    }
    return aggregate;
  }

  /** 单任务解析：目标 dataset（default → 展示 dataset；其他 → results-<id>-<taskId>）+ 任务态扫描 */
  private async runParseTask(
    actor: any,
    runId: string,
    input: any,
    task: ParseTaskConfig,
    displayDatasetId: string,
    categoryRules: CategoryRule[] | null,
    allowedDomains: string[],
    respectRobots: boolean,
    attachmentRules: string[],
    tenderContext: { enabled: boolean; region: string },
  ): Promise<ParsePhaseResult> {
    const stats = zeroStats();
    // 全量重放：input.full === true（parse 端点）或 input.mode === 'full'（采集编排模式）
    const full = input?.full === true || input?.mode === 'full';

    // 任务 dataset：default 与展示 dataset 合一；其他任务各自独立 dataset（按 (dataset_id, hash) 幂等去重）
    const taskDatasetId = task.id === 'default'
      ? displayDatasetId
      : await this.ensureTaskDataset(actor.id, task.id);

    // 分批扫描（full 全部 / incremental 仅 pending+failed）——parseOne 边处理边写任务态，
    // 游标按 id 升序稳定翻页不重不漏（任务态缺失行 = pending 惰性纳入）
    const batchSize = 100;
    let cursor = '';
    while (true) {
      const { rows } = await this.snapshotService.listSnapshots({
        siteId: actor.id,
        taskId: task.id,
        parseStatus: full ? undefined : 'pending',
        parseFailedIncluded: !full,
        cursor: cursor || undefined,
        orderById: true, // 全程 id 升序，保证游标翻页不重不漏
        limit: batchSize,
      });
      if (!rows.length) break;

      for (const snapshot of rows) {
        stats.total++;
        const r = await this.parseOne(
          snapshot.id,
          task,
          actor.id,
          categoryRules,
          allowedDomains,
          respectRobots,
          attachmentRules,
          tenderContext,
          taskDatasetId,
          runId,
        );
        stats[r.outcome]++;
        stats.newItems += r.newItems;
        stats.duplicateItems += r.duplicateItems;
        stats.linksFound += r.linksFound;
      }

      if (rows.length < batchSize) break;
      cursor = rows[rows.length - 1].id;
    }
    return stats;
  }

  /** 解析任务 dataset 获取/创建（results-<crawlerId>-<taskId>） */
  private async ensureTaskDataset(crawlerId: string, taskId: string): Promise<string> {
    const targetName = `results-${crawlerId}-${taskId}`;
    let targetDatasetId = (await this.datasetService.getDatasetByName(targetName))?.id ?? '';
    if (!targetDatasetId) {
      targetDatasetId = (
        await this.datasetService.createDataset({ name: targetName, crawlerId })
      ).id;
      this.logger.log(`创建解析任务 dataset: ${targetName} (${targetDatasetId})`);
    }
    return targetDatasetId;
  }

  /** 任务级过滤：URL 正则 + 菜单分类前缀（全部提供时须同时满足） */
  private taskAccepts(task: ParseTaskConfig, url: string, category: string): boolean {
    if (task.urlPattern) {
      try {
        if (!new RegExp(task.urlPattern, 'i').test(url)) return false;
      } catch {
        return false;
      }
    }
    if (task.categoryPatterns && task.categoryPatterns.length) {
      if (!task.categoryPatterns.some((p) => category.startsWith(p))) return false;
    }
    return true;
  }

  /** 状态落库：任务态必写；default 任务镜像快照 parse_status 列（旧 UI/API 兼容） */
  private async recordParseOutcome(
    snapshotId: string,
    task: ParseTaskConfig,
    crawlerId: string,
    status: string,
    extra?: { datasetId?: string; datasetItemId?: string; error?: string },
  ): Promise<void> {
    await this.snapshotService.upsertParseTaskState(snapshotId, task.id, crawlerId, status, extra).catch(() => {});
    if (task.id === 'default') {
      await this.snapshotService
        .updateParseStatus(snapshotId, status, {
          parseError: extra?.error,
          datasetId: extra?.datasetId,
          datasetItemId: extra?.datasetItemId,
        })
        .catch(() => {});
    }
  }

  /** 解析单条快照（某任务视角），返回结果类别与增量计数；失败隔离（异常不回抛，记入任务态） */
  private async parseOne(
    snapshotId: string,
    task: ParseTaskConfig,
    crawlerId: string,
    categoryRules: CategoryRule[] | null,
    allowedDomains: string[],
    respectRobots: boolean,
    attachmentRules: string[],
    tenderContext: { enabled: boolean; region: string },
    datasetId: string,
    runId: string,
  ): Promise<{ outcome: 'done' | 'skipped' | 'failed'; newItems: number; duplicateItems: number; linksFound: number }> {
    let row;
    let body;
    try {
      const content = await this.snapshotService.getSnapshotContent(snapshotId);
      row = content.row;
      body = content.body;
    } catch {
      await this.recordParseOutcome(snapshotId, task, crawlerId, 'failed', { error: '快照文件缺失' });
      return { outcome: 'failed', newItems: 0, duplicateItems: 0, linksFound: 0 };
    }

    // 任务过滤（规则匹配前）：URL 正则 + 分类前缀；规则/过滤变更需 full 重放才重新评估
    if (!this.taskAccepts(task, row.url, row.category)) {
      await this.recordParseOutcome(snapshotId, task, crawlerId, 'skipped', { error: '不匹配任务过滤' });
      return { outcome: 'skipped', newItems: 0, duplicateItems: 0, linksFound: 0 };
    }

    const rule = matchRule(task.rules, row.url);
    if (!rule) {
      await this.recordParseOutcome(snapshotId, task, crawlerId, 'skipped', { error: '无匹配规则' });
      return { outcome: 'skipped', newItems: 0, duplicateItems: 0, linksFound: 0 };
    }

    try {
      // charset 解码：非 UTF-8（GBK/GB2312/Big5 等）用 iconv-lite，失败回退 utf-8
      const charset = (row.charset || 'utf-8').toLowerCase().replace(/["']/g, '');
      let html: string;
      if (charset === '' || charset === 'utf-8' || charset === 'utf8') {
        html = body.toString('utf-8');
      } else {
        try {
          const iconv = await import('iconv-lite');
          html = iconv.decode(body, charset);
        } catch {
          html = body.toString('utf-8');
        }
      }

      if (rule.type === 'list') {
        // 列表页：提取详情链接回注 frontier（下次采集自动抓取）
        const hrefs = rule.itemLinkSelector
          ? extractAll(html, rule.itemLinkSelector, 'href')
          : [];
        const candidates: string[] = [];
        for (const href of hrefs) {
          try {
            const u = new URL(href, row.url);
            if (!['http:', 'https:'].includes(u.protocol)) continue;
            if (allowedDomains.length &&
              !this.frontierService.isAllowed(u.href, allowedDomains)) continue;
            candidates.push(u.href);
          } catch { /* 忽略非法链接 */ }
        }
        // robots 尊重（与采集层同策略）
        const robotsFiltered = await this.crawlService.filterByRobots(candidates, {
          respectRobots,
        });
        if (robotsFiltered.length) {
          await this.frontierService.enqueueUrls(row.siteId, robotsFiltered.map((u) => ({
            url: u, referrer: row.url, depth: 1,
            category: categorizeUrl(u, categoryRules)?.category ?? '',
          })));
        }
        await this.recordParseOutcome(snapshotId, task, crawlerId, 'done');
        return { outcome: 'done', newItems: 0, duplicateItems: 0, linksFound: robotsFiltered.length };
      }

      // fields / spa-fallback：字段抽取（SPA 快照为渲染后 DOM，同样适用）
      const fields = rule.fields || [];
      const item: Record<string, unknown> = {};
      for (const field of fields) {
        const raw = extractFieldsFromHtml(html, [field])[field.name];
        item[field.name] = raw;
      }
      // 附件识别：详情页 HTML 中匹配附件规则的链接 → 写附件索引（标准字段 attachments 回填 item）
      const found = attachmentRules.length ? scanHtmlForAttachments(html, row.url, attachmentRules) : [];
      if (found.length) item['attachments'] = found;

      // 招投标垂直：公告类型自动识别（未抽到时兜底）+ 项目编号提取兜底
      if (tenderContext.enabled) {
        const titleText = String(item['title'] ?? '').trim();
        const contentText = String(item['content'] ?? '');
        const currentType = String(item['tenderType'] ?? '').trim();
        if (!currentType) {
          const label = announceTypeLabel(detectAnnounceType(titleText, contentText));
          if (label) item['tenderType'] = label;
        }
        if (!String(item['tenderNo'] ?? '').trim()) {
          const no = extractProjectNo(titleText, contentText);
          if (no) item['tenderNo'] = no;
        }
      }
      // 兜底字段：SPA 无正文时至少保留元数据
      if (rule.type === 'spa-fallback') {
        item['_spa'] = true;
      }
      // 菜单分类：URL 确定性推导（同 URL 同分类 → 幂等 hash 安全），
      // 放 item 顶层供数据集直接消费；无匹配 = 不写入（保持数据干净）
      const cat = categorizeUrl(row.url, categoryRules);
      if (cat) {
        item['category'] = cat.category;
        item['categoryCodes'] = cat.categoryCodes;
      }
      // _meta 只用稳定字段（url/snapshotId/sha256/fetchedAt），
      // 保证同一快照重复解析产出相同内容 → dataset 幂等去重命中
      item['_meta'] = {
        url: row.url,
        snapshotId: snapshotId,
        sha256: row.sha256,
        charset: row.charset || 'utf-8',
        fetchedAt: row.fetchedAt,
      };

      const hasValue = Object.keys(item).some((k) => item[k] !== null && k !== '_meta');
      if (!hasValue) {
        await this.recordParseOutcome(snapshotId, task, crawlerId, 'skipped', { error: '未抽取到任何字段' });
        return { outcome: 'skipped', newItems: 0, duplicateItems: 0, linksFound: 0 };
      }

      // 幂等写任务 dataset（同内容 hash 自动去重，返回 null = 重复；返回对象含 id）
      const result = await this.datasetService.appendDatasetItem(datasetId, item, runId);
      const itemId = result?.id ?? '';
      // 附件索引落库（失败不影响解析结果，忽略）。
      // 幂等去重（duplicate）时 itemId 为空仍要记录：附件以 (crawler, snapshot, url) 为锚，
      // 与 item 生命周期解耦，重放/增量可自动补齐；datasetItemId 尽力回填。
      if (found.length) {
        await this.attachmentService
          .recordAttachments({
            crawlerId,
            snapshotId,
            datasetItemId: itemId,
            sourceUrl: row.url,
            found,
          })
          .catch(() => {});
      }
      // 招投标垂直：索引写入（同 dataset_item_id 幂等替换；duplicate 时 itemId 为空跳过，
      // 索引已由首次写入保留）
      if (tenderContext.enabled && itemId) {
        await this.tenderIndexService
          .upsert({
            datasetItemId: itemId,
            datasetId,
            crawlerId,
            region: tenderContext.region,
            item,
          })
          .catch(() => {});
      }
      await this.recordParseOutcome(snapshotId, task, crawlerId, 'done', { datasetId, datasetItemId: itemId });
      return {
        outcome: 'done',
        newItems: result ? 1 : 0,
        duplicateItems: result ? 0 : 1,
        linksFound: 0,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      await this.recordParseOutcome(snapshotId, task, crawlerId, 'failed', { error: errMsg.slice(0, 500) });
      return { outcome: 'failed', newItems: 0, duplicateItems: 0, linksFound: 0 };
    }
  }
}
