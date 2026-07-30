/**
 * 账单服务
 *
 * 职责：用量统计与账单聚合
 */
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { count, eq, sql } from 'drizzle-orm';
import { apifyActorTable, apifyRunTable, apifyDatasetTable, apifyActorVersionTable } from '../database/schema';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 获取用量账单 */
  async getBilling(userId: string): Promise<any> {
    const drizzle = await this.db.getDb();
    const now_ = new Date();
    const monthStart = new Date(now_.getFullYear(), now_.getMonth(), 1).toISOString();

    const [actorCount, monthRuns, totalRuns, storageStats, buildCount] = await Promise.all([
      drizzle.select({ total: count() }).from(apifyActorTable).execute(),
      drizzle
        .select({
          count: count(),
          totalDuration: sql<number>`COALESCE(SUM(duration_ms), 0)`,
          succeeded: sql<number>`SUM(CASE WHEN status='succeeded' THEN 1 ELSE 0 END)`,
          failed: sql<number>`SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END)`,
        })
        .from(apifyRunTable)
        .where(sql`${apifyRunTable.created_at} >= ${monthStart}`)
        .execute(),
      drizzle.select({ count: count() }).from(apifyRunTable).execute(),
      drizzle
        .select({
          datasetItems: sql<number>`COALESCE(SUM(item_count), 0)`,
          kvStores: sql<number>`COUNT(DISTINCT id)`,
        })
        .from(apifyDatasetTable)
        .where(eq(apifyDatasetTable.cleaned, 0))
        .execute(),
      drizzle
        .select({ count: count() })
        .from(apifyActorVersionTable)
        .where(sql`${apifyActorVersionTable.created_at} >= ${monthStart}`)
        .execute(),
    ]);

    const ac = actorCount[0]?.total ?? 0;
    const mr = monthRuns[0] || { count: 0, totalDuration: 0, succeeded: 0, failed: 0 };
    const tr = totalRuns[0]?.count ?? 0;
    const ss = storageStats[0] || { datasetItems: 0, kvStores: 0 };
    const bc = buildCount[0]?.count ?? 0;
    const runSeconds = Math.round(Number(mr.totalDuration) / 1000);
    const computeUnits = Number((runSeconds / 3600).toFixed(3));
    const runPct = Number(mr.count) > 0 ? 55 : 0;
    const storePct = Number(ss.datasetItems) > 0 ? 20 : 0;
    const buildPct = bc > 0 ? 15 : 0;
    const otherPct = runPct > 0 ? 10 : 100;

    return {
      currentUsage: {
        computeUnits,
        runsCount: Number(mr.count),
        storageBytes: Number(ss.datasetItems) * 512,
        buildCount: bc,
        activeActors: Number(ac),
        totalRuns: Number(tr),
        succeededRuns: Number(mr.succeeded),
        failedRuns: Number(mr.failed),
      },
      billingPeriod: { start: monthStart.slice(0, 10), end: '' },
      plan: {
        name: '自托管版',
        price: 0,
        period: '免费',
        description: '自部署社区版',
      },
      usageBreakdown: [
        { category: '计算单元', percentage: runPct, cost: 0 },
        { category: '数据存储', percentage: storePct, cost: 0 },
        { category: '构建次数', percentage: buildPct, cost: 0 },
        { category: '其他', percentage: otherPct, cost: 0 },
      ],
      invoices: [],
    };
  }
}
