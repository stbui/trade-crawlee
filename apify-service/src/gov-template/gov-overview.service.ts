/**
 * 政务平台：站点运维总览聚合服务
 *
 * 聚合全部爬虫站点：数据量 / 快照数 / 附件状态 / 最近质检 / 健康判定 + 磁盘占用 + 数据量趋势。
 * 健康判定：最新质检报告 pass/warn/fail → healthy/warning/unhealthy；无报告时按最近运行状态兜底。
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  apifyCrawlerTable,
  apifyDatasetTable,
  apifyDatasetItemTable,
  apifySnapshotTable,
  apifyAttachmentTable,
  apifyQualityReportTable,
} from '../database/schema';
import { and, count, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { safeJson } from '../common/utils';
import { CrawlerService } from '../crawler/crawler.service';
import { CrawlService } from '../crawl/crawl.service';
import { crawlerToSiteHttpTemplate } from '../crawl/crawler-migration';
import { parseSiteConfig } from '../crawl/site-config';
import type { QualityIssue } from '../quality/quality.service';

export type SiteHealth = 'healthy' | 'warning' | 'unhealthy' | 'unknown';

export interface SiteHealthSummary {
  crawlerId: string;
  name: string;
  description: string;
  scenario: string;
  region: string;
  /** 健康评分 0-100（核心字段完整率 = 1 - 空值率；无报告 null） */
  healthScore: number | null;
  totalRuns: number;
  lastRunAt: string;
  lastRunStatus: string;
  dataItems: number;
  snapshotCount: number;
  attachmentCount: number;
  attachmentPending: number;
  attachmentFailed: number;
  latestReport: { status: string; createdAt: string; failIssues: number } | null;
  health: SiteHealth;
}

export interface SiteOverviewData {
  sites: SiteHealthSummary[];
  totals: {
    sites: number;
    healthy: number;
    warning: number;
    unhealthy: number;
    unknown: number;
    dataItems: number;
    snapshots: number;
    attachments: number;
    attachmentPending: number;
    attachmentFailed: number;
    /** 今日新增公告/数据条目 */
    todayNewItems: number;
  };
  disk: { snapshotsBytes: number; attachmentsBytes: number; totalBytes: number; thresholdExceeded: boolean };
  /** 近 14 天每日新增数据条目（全部站点汇总） */
  trends: Array<{ date: string; count: number }>;
  /** 非健康站点的最新问题清单（异常列表数据源） */
  failIssues: Array<{
    crawlerId: string;
    crawlerName: string;
    reportStatus: string;
    createdAt: string;
    issues: QualityIssue[];
  }>;
}

@Injectable()
export class GovOverviewService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crawlerService: CrawlerService,
    private readonly crawlService: CrawlService,
  ) {}

  async overview(): Promise<SiteOverviewData> {
    const drizzle = await this.db.getDb();
    const crawlerRows = await drizzle.select().from(apifyCrawlerTable).orderBy(apifyCrawlerTable.created_at).execute();
    const ids = crawlerRows.map((c) => c.id);
    const empty: SiteOverviewData = {
      sites: [],
      totals: {
        sites: 0, healthy: 0, warning: 0, unhealthy: 0, unknown: 0,
        dataItems: 0, snapshots: 0, attachments: 0, attachmentPending: 0, attachmentFailed: 0,
        todayNewItems: 0,
      },
      disk: await this.diskUsage(),
      trends: await this.trends(),
      failIssues: [],
    };
    if (!ids.length) return empty;

    // 数据量（dataset items 真实计数，按 crawler 分组）
    const dsRows = await drizzle
      .select({ crawlerId: apifyDatasetTable.crawler_id, cnt: count() })
      .from(apifyDatasetItemTable)
      .innerJoin(apifyDatasetTable, eq(apifyDatasetItemTable.dataset_id, apifyDatasetTable.id))
      .where(inArray(apifyDatasetTable.crawler_id, ids))
      .groupBy(apifyDatasetTable.crawler_id)
      .execute();
    const dataItemsBySite = new Map(dsRows.map((r) => [r.crawlerId, Number(r.cnt)]));

    // 快照数
    const snapRows = await drizzle
      .select({ siteId: apifySnapshotTable.site_id, cnt: count() })
      .from(apifySnapshotTable)
      .where(inArray(apifySnapshotTable.site_id, ids))
      .groupBy(apifySnapshotTable.site_id)
      .execute();
    const snapsBySite = new Map(snapRows.map((r) => [r.siteId, Number(r.cnt)]));

    // 附件状态计数
    const attRows = await drizzle
      .select({
        crawlerId: apifyAttachmentTable.crawler_id,
        status: apifyAttachmentTable.status,
        cnt: count(),
      })
      .from(apifyAttachmentTable)
      .where(inArray(apifyAttachmentTable.crawler_id, ids))
      .groupBy(apifyAttachmentTable.crawler_id, apifyAttachmentTable.status)
      .execute();
    const attBySite = new Map<string, { total: number; pending: number; failed: number }>();
    for (const r of attRows) {
      const cur = attBySite.get(r.crawlerId) ?? { total: 0, pending: 0, failed: 0 };
      cur.total += Number(r.cnt);
      if (r.status === 'pending') cur.pending += Number(r.cnt);
      if (r.status === 'failed') cur.failed += Number(r.cnt);
      attBySite.set(r.crawlerId, cur);
    }

    // 每站点最新质检报告（按 created_at 倒序全取，JS 取每 crawler 首条）
    const reportRows = await drizzle
      .select()
      .from(apifyQualityReportTable)
      .where(inArray(apifyQualityReportTable.crawler_id, ids))
      .orderBy(desc(apifyQualityReportTable.created_at))
      .execute();
    const reportBySite = new Map<string, (typeof reportRows)[number]>();
    for (const r of reportRows) {
      if (!reportBySite.has(r.crawler_id)) reportBySite.set(r.crawler_id, r);
    }

    const sites: SiteHealthSummary[] = [];
    const failIssues: SiteOverviewData['failIssues'] = [];
    for (const c of crawlerRows) {
      const att = attBySite.get(c.id) ?? { total: 0, pending: 0, failed: 0 };
      const latest = reportBySite.get(c.id);
      let health: SiteHealth;
      if (latest) {
        health = latest.status === 'pass' ? 'healthy' : latest.status === 'warn' ? 'warning' : 'unhealthy';
      } else if (c.last_run_status === 'failed') {
        health = 'unhealthy';
      } else if (c.last_run_status === 'succeeded' || c.total_runs > 0) {
        health = 'unknown';
      } else {
        health = 'unknown';
      }
      const failIssuesCount = latest
        ? (Array.isArray(safeJson(latest.issues, [])) ? (safeJson<QualityIssue[]>(latest.issues, [])).filter((i) => i.level === 'fail').length : 0)
        : 0;
      // 健康评分 = 核心字段完整率（1 - 空值率）
      const emptyRate = latest ? Number(safeJson<Record<string, unknown>>(latest.metrics, {}).emptyRate ?? '') : NaN;
      const healthScore = Number.isFinite(emptyRate) ? Math.round((1 - Math.min(1, Math.max(0, emptyRate))) * 100) : null;
      sites.push({
        crawlerId: c.id,
        name: c.name,
        description: c.description ?? '',
        scenario: c.template_id ?? '',
        region: c.region ?? '',
        healthScore,
        totalRuns: Number(c.total_runs) || 0,
        lastRunAt: c.last_run_at ?? '',
        lastRunStatus: c.last_run_status ?? '',
        dataItems: dataItemsBySite.get(c.id) ?? 0,
        snapshotCount: snapsBySite.get(c.id) ?? 0,
        attachmentCount: att.total,
        attachmentPending: att.pending,
        attachmentFailed: att.failed,
        latestReport: latest
          ? { status: latest.status, createdAt: latest.created_at, failIssues: failIssuesCount }
          : null,
        health,
      });
      if (latest && latest.status !== 'pass') {
        failIssues.push({
          crawlerId: c.id,
          crawlerName: c.name,
          reportStatus: latest.status,
          createdAt: latest.created_at,
          issues: Array.isArray(safeJson(latest.issues, [])) ? safeJson<QualityIssue[]>(latest.issues, []) : [],
        });
      }
    }

    // 今日新增（全部站点）
    const todayStart = new Date().toISOString().slice(0, 10);
    const [todayRow] = await drizzle
      .select({ cnt: count() })
      .from(apifyDatasetItemTable)
      .where(and(sql`${apifyDatasetItemTable.created_at} != ''`, sql`substr(${apifyDatasetItemTable.created_at}, 1, 10) = ${todayStart}`))
      .execute();

    const totals: SiteOverviewData['totals'] = {
      sites: sites.length,
      healthy: sites.filter((s) => s.health === 'healthy').length,
      warning: sites.filter((s) => s.health === 'warning').length,
      unhealthy: sites.filter((s) => s.health === 'unhealthy').length,
      unknown: sites.filter((s) => s.health === 'unknown').length,
      dataItems: sites.reduce((a, s) => a + s.dataItems, 0),
      snapshots: sites.reduce((a, s) => a + s.snapshotCount, 0),
      attachments: sites.reduce((a, s) => a + s.attachmentCount, 0),
      attachmentPending: sites.reduce((a, s) => a + s.attachmentPending, 0),
      attachmentFailed: sites.reduce((a, s) => a + s.attachmentFailed, 0),
      todayNewItems: Number(todayRow?.cnt) ?? 0,
    };

    const [disk, trends] = await Promise.all([this.diskUsage(), this.trends()]);
    return { sites, totals, disk, trends, failIssues };
  }

  /** 磁盘占用：快照与附件目录总字节 + 阈值告警（>50GB） */
  private async diskUsage(): Promise<{ snapshotsBytes: number; attachmentsBytes: number; totalBytes: number; thresholdExceeded: boolean }> {
    const snapDir = process.env.APIFY_SNAPSHOT_DIR || resolve(process.cwd(), 'data', 'snapshots');
    const attDir = process.env.APIFY_ATTACHMENT_DIR || resolve(process.cwd(), 'data', 'attachments');
    const [snapshotsBytes, attachmentsBytes] = await Promise.all([dirBytes(snapDir), dirBytes(attDir)]);
    const totalBytes = snapshotsBytes + attachmentsBytes;
    const thresholdBytes = Number(process.env.APIFY_DISK_THRESHOLD_GB || 50) * 1024 * 1024 * 1024;
    return { snapshotsBytes, attachmentsBytes, totalBytes, thresholdExceeded: totalBytes > thresholdBytes };
  }

  /** 站点级存储统计：快照/附件数量与磁盘占用 + 保留策略（生命周期管理视图） */
  async storageStats(crawlerId: string): Promise<SiteStorageStats> {
    const drizzle = await this.db.getDb();
    const [crawlerRow] = await drizzle
      .select({
        snapshot_policy: apifyCrawlerTable.snapshot_policy,
      })
      .from(apifyCrawlerTable)
      .where(eq(apifyCrawlerTable.id, crawlerId))
      .execute();
    const policy = safeJson<{ keepVersionsPerUrl?: number; maxAgeDays?: number; storeHeaders?: boolean }>(
      crawlerRow?.snapshot_policy ?? '',
      { keepVersionsPerUrl: 3, maxAgeDays: 90, storeHeaders: true },
    );

    const [snapCountRow] = await drizzle
      .select({ cnt: count() })
      .from(apifySnapshotTable)
      .where(eq(apifySnapshotTable.site_id, crawlerId))
      .execute();
    const attRows = await drizzle
      .select({
        status: apifyAttachmentTable.status,
        size: apifyAttachmentTable.size,
        cnt: count(),
      })
      .from(apifyAttachmentTable)
      .where(eq(apifyAttachmentTable.crawler_id, crawlerId))
      .groupBy(apifyAttachmentTable.status)
      .execute();

    const snapDir = resolve(process.env.APIFY_SNAPSHOT_DIR || resolve(process.cwd(), 'data', 'snapshots'), crawlerId);
    const attDir = resolve(process.env.APIFY_ATTACHMENT_DIR || resolve(process.cwd(), 'data', 'attachments'), crawlerId);
    const [snapBytes, attBytes] = await Promise.all([dirBytes(snapDir), dirBytes(attDir)]);

    const attachments = {
      count: attRows.reduce((a, r) => a + Number(r.cnt), 0),
      doneBytes: attBytes,
      pending: Number(attRows.find((r) => r.status === 'pending')?.cnt ?? 0),
      failed: Number(attRows.find((r) => r.status === 'failed')?.cnt ?? 0),
    };
    return {
      crawlerId,
      snapshots: { count: Number(snapCountRow?.cnt) ?? 0, sizeBytes: snapBytes },
      attachments,
      policy: {
        keepVersionsPerUrl: Number(policy.keepVersionsPerUrl) || 3,
        maxAgeDays: Number(policy.maxAgeDays) || 90,
        storeHeaders: policy.storeHeaders !== false,
      },
    };
  }

  /** 手动触发快照保留策略清理（生命周期管理），返回删除统计与释放空间 */
  async cleanup(crawlerId: string): Promise<{ deletedRows: number; deletedFiles: number; freedBytes: number }> {
    const crawler = await this.crawlerService.getCrawlerById(crawlerId);
    if (!crawler) throw new BadRequestException(`爬虫不存在: ${crawlerId}`);
    const siteConfig = parseSiteConfig(crawlerToSiteHttpTemplate(crawler));
    const snapDir = resolve(process.env.APIFY_SNAPSHOT_DIR || resolve(process.cwd(), 'data', 'snapshots'), crawlerId);
    const before = await dirBytes(snapDir);
    const result = await this.crawlService.cleanupSnapshots(crawlerId, siteConfig);
    const after = await dirBytes(snapDir);
    return { ...result, freedBytes: Math.max(0, before - after) };
  }

  /** 近 14 天每日新增数据条目（按 created_at 日期分组） */
  private async trends(): Promise<Array<{ date: string; count: number }>> {
    const drizzle = await this.db.getDb();
    const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
    const rows = await drizzle
      .select({
        date: sql<string>`substr(${apifyDatasetItemTable.created_at}, 1, 10)`,
        cnt: count(),
      })
      .from(apifyDatasetItemTable)
      .where(and(sql`${apifyDatasetItemTable.created_at} != ''`, gte(apifyDatasetItemTable.created_at, since)))
      .groupBy(sql`1`)
      .orderBy(sql`1`)
      .execute();
    return rows.map((r) => ({ date: r.date, count: Number(r.cnt) }));
  }
}

/** 站点级存储统计（生命周期管理：容量视图 + 清理入口的数据源） */
export interface SiteStorageStats {
  crawlerId: string;
  snapshots: { count: number; sizeBytes: number };
  attachments: { count: number; doneBytes: number; pending: number; failed: number };
  policy: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
}

/** 递归统计目录字节（容错：不存在的目录/单文件失败忽略） */
async function dirBytes(dir: string): Promise<number> {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop()!;
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = join(cur, e.name);
      if (e.isDirectory()) {
        stack.push(p);
      } else if (e.isFile()) {
        try {
          const st = await stat(p);
          total += st.size;
        } catch { /* 忽略 */ }
      }
    }
  }
  return total;
}
