/**
 * 离线解析服务（模块 B）
 *
 * 职责：读取本地快照 → 按 parseRules 批量抽取结构化数据 → 幂等写 dataset
 * - 纯离线：不发起任何网络请求（重定向/编码全部来自快照元数据）
 * - 幂等：dataset 已有 (dataset_id, hash) 去重；快照 parse_status 追踪
 * - 全量重放：站点改版后修改规则 → full 模式重放历史快照，零重新抓取
 * - 列表规则产出的详情链接回注 frontier（采集-解析闭环）
 */
import { Injectable, Logger } from '@nestjs/common';
import { SnapshotService } from '../snapshot/snapshot.service';
import { FrontierService } from '../crawl/frontier.service';
import { CrawlService } from '../crawl/crawl.service';
import { DatasetService } from '../datasets/datasets.service';
import { parseParseRules, matchRule, ParseRule } from './parse-rules';
import { extractFieldsFromHtml, extractAll } from './parsing-core';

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

@Injectable()
export class ParseService {
  private readonly logger = new Logger(ParseService.name);

  constructor(
    private readonly snapshotService: SnapshotService,
    private readonly frontierService: FrontierService,
    private readonly crawlService: CrawlService,
    private readonly datasetService: DatasetService,
  ) {}

  /**
   * 批量解析阶段：
   * - mode 'full' → 全量重放（历史快照全部重新解析，规则迭代场景）
   * - mode 其他/缺省 → 增量（仅 parse_status=pending 的快照）
   */
  async runParsePhase(
    actor: any,
    runId: string,
    input: any,
    datasetId: string,
  ): Promise<ParsePhaseResult> {
    const config = parseParseRules((actor.httpTemplate || {}).parseRules);
    const siteConfig = (actor.httpTemplate || {}).site || {};
    const allowedDomains = Array.isArray(siteConfig.allowedDomains) && siteConfig.allowedDomains.length
      ? siteConfig.allowedDomains
      : [];
    const respectRobots = typeof siteConfig.respectRobots === 'boolean' ? siteConfig.respectRobots : true;

    // 全量重放：input.full === true（parse 端点）或 input.mode === 'full'（采集编排模式）
    const mode = input?.full === true || input?.mode === 'full' ? 'full' : 'incremental';
    const stats: ParsePhaseResult = {
      total: 0, done: 0, skipped: 0, failed: 0,
      newItems: 0, duplicateItems: 0, linksFound: 0,
    };

    // 解析目标：actor 级固定 dataset（资讯库，跨 run 幂等积累）。
    // 同一快照重复解析 → 同 (dataset_id, hash) → 去重命中 → 0 新增（重放不产生堆积）
    const targetName = `results-${actor.id}`;
    let targetDatasetId =
      (await this.datasetService.getDatasetByName(targetName))?.id ?? '';
    if (!targetDatasetId) {
      targetDatasetId = (
        await this.datasetService.createDataset({ name: targetName, actorId: actor.id })
      ).id;
      this.logger.log(`创建解析目标 dataset: ${targetName} (${targetDatasetId})`);
    }
    if (targetDatasetId !== datasetId) {
      this.logger.log(`解析写入 actor 固定 dataset: ${targetName}, 而非 run dataset`);
    }

    if (mode === 'full' && !config.length) {
      this.logger.log(`全量重放但无 parseRules: site=${actor.id}`);
    }

    // 分批扫描（full 全部 / incremental 仅 pending）
    // 统一用 id 游标分页：parseOne 边处理边把行改出 pending，
    // offset 分页会因集合缩小而跳行；游标按 id 升序稳定翻页不重不漏
    const batchSize = 100;
    let cursor = '';
    while (true) {
      // 增量模式：pending + failed 都纳入 —— 解析失败不再终态，下次 run 自动重试（M7）
      const { rows } = await this.snapshotService.listSnapshots({
        siteId: actor.id,
        parseStatus: mode === 'full' ? undefined : 'pending',
        parseFailedIncluded: mode === 'incremental',
        cursor: cursor || undefined,
        limit: batchSize,
      });
      if (!rows.length) break;

      for (const snapshot of rows) {
        stats.total++;
        const r = await this.parseOne(
          snapshot.id,
          config,
          allowedDomains,
          respectRobots,
          targetDatasetId,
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

    this.logger.log(
      `解析阶段完成: site=${actor.id}, run=${runId}, mode=${mode}, ` +
        `total=${stats.total}, done=${stats.done}, skipped=${stats.skipped}, ` +
        `failed=${stats.failed}, newItems=${stats.newItems}, duplicate=${stats.duplicateItems}, ` +
        `linksFound=${stats.linksFound}`,
    );
    return stats;
  }

  /** 解析单条快照，返回结果类别与增量计数；失败隔离（异常不回抛，记入 parse_status） */
  private async parseOne(
    snapshotId: string,
    rules: ParseRule[],
    allowedDomains: string[],
    respectRobots: boolean,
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
      await this.snapshotService
        .updateParseStatus(snapshotId, 'failed', { parseError: '快照文件缺失' })
        .catch(() => {});
      return { outcome: 'failed', newItems: 0, duplicateItems: 0, linksFound: 0 };
    }

    const rule = matchRule(rules, row.url);
    if (!rule) {
      await this.snapshotService
        .updateParseStatus(snapshotId, 'skipped', { parseError: '无匹配规则' })
        .catch(() => {});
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
          })));
        }
        await this.snapshotService.updateParseStatus(snapshotId, 'done');
        return { outcome: 'done', newItems: 0, duplicateItems: 0, linksFound: robotsFiltered.length };
      }

      // fields / spa-fallback：字段抽取（SPA 快照为渲染后 DOM，同样适用）
      const fields = rule.fields || [];
      const item: Record<string, unknown> = {};
      for (const field of fields) {
        const raw = extractFieldsFromHtml(html, [field])[field.name];
        item[field.name] = raw;
      }
      // 兜底字段：SPA 无正文时至少保留元数据
      if (rule.type === 'spa-fallback') {
        item['_spa'] = true;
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
        await this.snapshotService
          .updateParseStatus(snapshotId, 'skipped', { parseError: '未抽取到任何字段' })
          .catch(() => {});
        return { outcome: 'skipped', newItems: 0, duplicateItems: 0, linksFound: 0 };
      }

      // 幂等写 dataset（同内容 hash 自动去重，返回 null = 重复；返回对象含 id）
      const result = await this.datasetService.appendDatasetItem(datasetId, item, runId);
      const itemId = result?.id ?? '';
      await this.snapshotService
        .updateParseStatus(snapshotId, 'done', { datasetId, datasetItemId: itemId })
        .catch((err: unknown) => {
          this.logger.error(`快照状态回写失败: snapshot=${snapshotId}, ${err instanceof Error ? err.message : String(err)}`);
        });
      return {
        outcome: 'done',
        newItems: result ? 1 : 0,
        duplicateItems: result ? 0 : 1,
        linksFound: 0,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      await this.snapshotService
        .updateParseStatus(snapshotId, 'failed', { parseError: errMsg.slice(0, 500) })
        .catch(() => {});
      return { outcome: 'failed', newItems: 0, duplicateItems: 0, linksFound: 0 };
    }
  }
}
