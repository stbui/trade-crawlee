/**
 * 政务平台：数据质量质检引擎
 *
 * 解析 run 结束后自动生成报告（run.service 编排处调用）：
 * - 命中率 hitRate：解析成功 / (成功+失败)（skipped 为正常任务过滤，不计）
 * - 空值率 emptyRate：场景 required 标准字段缺失比例（需 template_id 对应场景）
 * - 完整性 completeness：本轮 dataset 总量 vs 上轮 run 条数环比（骤降报警）
 * - 疑似改版 siteChange：命中率越界 / 本轮零新增时的代理信号（真实 DOM 指纹检测为后续增强）
 * 判定阈值来自 crawler.quality_thresholds（模板预置），缺省用公共默认。
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { apifyCrawlerTable, apifyQualityReportTable, apifyDatasetItemTable, apifyRunTable } from '../database/schema';
import { and, eq, desc, count } from 'drizzle-orm';
import { uid, now, safeJson } from '../common/utils';
import { getGovScenario, getGovScenarioFields } from '../gov-template/scenarios';
import { COMMON_QUALITY_THRESHOLDS, GovTemplateQualityThresholds } from '../gov-template/templates';

export interface ParseStatsInput {
  done: number;
  failed: number;
  newItems: number;
}

export interface QualityMetrics {
  hitRate: number | null;
  emptyRate: number | null;
  totalItems: number;
  prevItems: number;
  dropRate: number | null;
  newItems: number;
}

export interface QualityIssue {
  type: 'hitRate' | 'emptyRate' | 'completeness' | 'siteChange';
  level: 'warn' | 'fail';
  message: string;
}

export interface QualityReportData {
  id: string;
  crawlerId: string;
  runId: string;
  scenario: string;
  status: 'pass' | 'warn' | 'fail';
  metrics: QualityMetrics;
  thresholds: GovTemplateQualityThresholds;
  issues: QualityIssue[];
  createdAt: string;
}

/** 空值判定：null/空串/空白/空数组/空对象 */
export function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v).length === 0;
  return false;
}

const pct = (n: number): string => `${Math.round(n * 100)}%`;

@Injectable()
export class QualityService {
  private readonly logger = new Logger(QualityService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 生成质检报告（幂等：同 run 只出一份；失败抛错由调用方隔离） */
  async generateReport(
    crawlerId: string,
    runId: string,
    datasetId: string,
    stats: ParseStatsInput,
  ): Promise<QualityReportData> {
    const drizzle = await this.db.getDb();
    const [crawlerRow] = await drizzle
      .select({ template_id: apifyCrawlerTable.template_id, quality_thresholds: apifyCrawlerTable.quality_thresholds })
      .from(apifyCrawlerTable)
      .where(eq(apifyCrawlerTable.id, crawlerId))
      .execute();

    const templateId = crawlerRow?.template_id ?? '';
    const scenario = getGovScenario(templateId);
    const rawThresholds = safeJson<Record<string, unknown>>(crawlerRow?.quality_thresholds ?? '', {});
    // 注意 maxEmptyRate 不能用 `||`/`??` 兜底：Number(undefined)=NaN 且 `??` 不拦 NaN
    const numOr = (v: unknown, d: number): number => (Number.isFinite(Number(v)) ? Number(v) : d);
    const thresholds: GovTemplateQualityThresholds = {
      minHitRate: numOr(rawThresholds.minHitRate, COMMON_QUALITY_THRESHOLDS.minHitRate),
      maxEmptyRate: numOr(rawThresholds.maxEmptyRate, COMMON_QUALITY_THRESHOLDS.maxEmptyRate),
      completenessDrop: numOr(rawThresholds.completenessDrop, COMMON_QUALITY_THRESHOLDS.completenessDrop),
    };

    // 命中率
    const hitDenominator = stats.done + stats.failed;
    const hitRate = hitDenominator > 0 ? stats.done / hitDenominator : null;

    // 空值率：场景 required 字段（含公共核 title/content/publishAt/sourceUrl；无场景/无 dataset 跳过）
    let emptyRate: number | null = null;
    if (scenario && datasetId) {
      const items = await drizzle
        .select({ data: apifyDatasetItemTable.data })
        .from(apifyDatasetItemTable)
        .where(eq(apifyDatasetItemTable.dataset_id, datasetId))
        .limit(500)
        .execute();
      const required = getGovScenarioFields(scenario.id).filter((f) => f.required).map((f) => f.name);
      let emptyCells = 0;
      let totalCells = 0;
      for (const it of items) {
        const data = safeJson<Record<string, unknown>>(it.data, {});
        for (const name of required) {
          totalCells++;
          if (isEmptyValue(data[name])) emptyCells++;
        }
      }
      emptyRate = totalCells > 0 ? emptyCells / totalCells : null;
    }

    // 完整性：当前 dataset 总量 vs 上轮 run 条数
    const [totalRow] = datasetId
      ? await drizzle.select({ cnt: count() }).from(apifyDatasetItemTable).where(eq(apifyDatasetItemTable.dataset_id, datasetId)).execute()
      : [{ cnt: 0 }];
    const totalItems = Number(totalRow?.cnt) ?? 0;
    const runs = await drizzle
      .select({ id: apifyRunTable.id, items_count: apifyRunTable.items_count })
      .from(apifyRunTable)
      .where(and(eq(apifyRunTable.crawler_id, crawlerId), eq(apifyRunTable.status, 'succeeded')))
      .orderBy(desc(apifyRunTable.created_at))
      .limit(20)
      .execute();
    // 上轮 = 除当前 run 外最近一份成功 run 的条数
    const other = runs.find((r) => r.id !== runId);
    const prevItems = Number(other?.items_count) || 0;
    const dropRate = prevItems > 0 ? Math.max(0, prevItems - totalItems) / prevItems : null;

    // 问题清单
    const issues: QualityIssue[] = [];
    if (hitRate !== null && hitRate < thresholds.minHitRate) {
      issues.push({
        type: 'hitRate',
        level: 'fail',
        message: `解析命中率 ${pct(hitRate)} 低于阈值 ${pct(thresholds.minHitRate)}（成功 ${stats.done} / 失败 ${stats.failed}）`,
      });
    }
    if (emptyRate !== null && emptyRate > thresholds.maxEmptyRate) {
      issues.push({
        type: 'emptyRate',
        level: 'fail',
        message: `关键字段空值率 ${pct(emptyRate)} 超过阈值 ${pct(thresholds.maxEmptyRate)}，请核对解析规则字段映射`,
      });
    }
    if (dropRate !== null && dropRate > thresholds.completenessDrop) {
      issues.push({
        type: 'completeness',
        level: 'fail',
        message: `数据总量较上轮减少 ${pct(dropRate)}（${prevItems} → ${totalItems}），疑似漏采或数据被清空`,
      });
    } else if (stats.newItems === 0 && prevItems > 0) {
      issues.push({
        type: 'completeness',
        level: 'warn',
        message: '本轮无新增数据（上轮已有存量），疑似解析失效或站点改版',
      });
    }
    if (issues.some((i) => i.type === 'hitRate' || i.type === 'completeness')) {
      issues.push({
        type: 'siteChange',
        level: 'warn',
        message: '疑似站点改版或结构变化，建议核对栏目页与解析规则后全量重放',
      });
    }

    const status: 'pass' | 'warn' | 'fail' = issues.some((i) => i.level === 'fail')
      ? 'fail'
      : issues.some((i) => i.level === 'warn')
        ? 'warn'
        : 'pass';

    const report: QualityReportData = {
      id: uid(),
      crawlerId,
      runId,
      scenario: scenario?.id ?? '',
      status,
      metrics: { hitRate, emptyRate, totalItems, prevItems, dropRate, newItems: stats.newItems },
      thresholds,
      issues,
      createdAt: now(),
    };
    await drizzle
      .insert(apifyQualityReportTable)
      .values({
        id: report.id,
        crawler_id: crawlerId,
        run_id: runId,
        scenario: report.scenario,
        status: report.status,
        metrics: JSON.stringify(report.metrics),
        thresholds: JSON.stringify(report.thresholds),
        issues: JSON.stringify(report.issues),
        created_at: report.createdAt,
      })
      .execute();
    this.logger.log(
      `质检完成: crawler=${crawlerId}, run=${runId}, status=${report.status}, ` +
        `hitRate=${hitRate === null ? '-' : pct(hitRate)}, emptyRate=${emptyRate === null ? '-' : pct(emptyRate)}, ` +
        `items=${totalItems}(prev ${prevItems}), issues=${issues.length}`,
    );
    return report;
  }

  /** 报告列表（最新在前） */
  async list(crawlerId: string, opts: { offset?: number; limit?: number } = {}): Promise<{ items: QualityReportData[]; total: number }> {
    const drizzle = await this.db.getDb();
    const [totalRow] = await drizzle
      .select({ cnt: count() })
      .from(apifyQualityReportTable)
      .where(eq(apifyQualityReportTable.crawler_id, crawlerId))
      .execute();
    const rows = await drizzle
      .select()
      .from(apifyQualityReportTable)
      .where(eq(apifyQualityReportTable.crawler_id, crawlerId))
      .orderBy(desc(apifyQualityReportTable.created_at))
      .offset(opts.offset ?? 0)
      .limit(opts.limit ?? 20)
      .execute();
    const items = rows.map((r) => ({
      id: r.id,
      crawlerId: r.crawler_id,
      runId: r.run_id,
      scenario: r.scenario ?? '',
      status: r.status as QualityReportData['status'],
      metrics: safeJson<QualityMetrics>(r.metrics, {} as QualityMetrics),
      thresholds: safeJson<GovTemplateQualityThresholds>(r.thresholds, COMMON_QUALITY_THRESHOLDS),
      issues: Array.isArray(safeJson(r.issues, [])) ? safeJson<QualityIssue[]>(r.issues, []) : [],
      createdAt: r.created_at,
    }));
    return { items, total: Number(totalRow?.cnt) ?? 0 };
  }
}
