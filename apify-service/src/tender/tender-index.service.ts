/**
 * 招投标垂直：公告索引服务
 *
 * apify_tender_item 索引表支撑三大能力：
 * 1. 项目自动关联：以项目编号（tender_no）串联同一项目全部阶段公告（招标→变更→中标时间线）
 * 2. 公告多维筛选：类型/地区/时间/金额/关键词（列索引查询，免 JSON 扫描）
 * 3. 标准台账导出：Excel（全标准字段 + 附件链接）
 *
 * 索引行在解析落库时写入（parse.service 集成）；手动补关联仅更新索引 + dataset item data。
 */
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { apifyTenderItemTable, apifyDatasetItemTable, apifyAttachmentTable } from '../database/schema';
import { and, eq, gt, gte, inArray, like, or, lt, sql } from 'drizzle-orm';
import { uid, now } from '../common/utils';
import * as XLSX from 'xlsx';
import type { TenderAnnounceType } from './announce-type';

export interface TenderIndexFilter {
  crawlerId?: string;
  tenderType?: string;
  region?: string;
  dateFrom?: string;
  dateTo?: string;
  minAmount?: number;
  maxAmount?: number;
  keyword?: string;
  tenderNo?: string;
  offset?: number;
  limit?: number;
}

/** 金额清洗：'¥5,000,000.00 元' → 5000000（剥货币符号/千分位/单位词，不换算万单位） */
export function parseAmount(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 项目编号兜底提取：常见格式「项目编号：XXX」 */
const PROJECT_NO_RE = /(?:项目编号|采购编号|招标编号|项目文号|项目号)[：:]\s*([A-Za-z0-9][A-Za-z0-9\-－_（）()]{2,})/;
export function extractProjectNo(title: string, content?: string): string {
  const text = `${title || ''}\n${content || ''}`;
  const m = PROJECT_NO_RE.exec(text);
  return m ? m[1].trim() : '';
}

@Injectable()
export class TenderIndexService {
  constructor(private readonly db: DatabaseService) {}

  /** 解析落库后写入索引（同 dataset_item_id 幂等替换） */
  async upsert(input: {
    datasetItemId: string;
    datasetId: string;
    crawlerId: string;
    region: string;
    item: Record<string, unknown>;
  }): Promise<void> {
    if (!input.datasetItemId) return;
    const item = input.item;
    const title = String(item['title'] ?? '').trim();
    const tenderNo = String(item['tenderNo'] ?? '').trim();
    if (!title && !tenderNo) return; // 无标题无编号不建索引（垃圾页）

    const drizzle = await this.db.getDb();
    // 幂等替换（同 dataset_item_id 先删后插，无唯一约束依赖）
    await drizzle
      .delete(apifyTenderItemTable)
      .where(eq(apifyTenderItemTable.dataset_item_id, input.datasetItemId))
      .execute();
    await drizzle
      .insert(apifyTenderItemTable)
      .values({
        id: uid(),
        dataset_item_id: input.datasetItemId,
        dataset_id: input.datasetId,
        crawler_id: input.crawlerId,
        region: input.region,
        title,
        tender_no: tenderNo,
        tender_type: String(item['tenderType'] ?? ''),
        publisher: String(item['tenderer'] ?? item['sourceOrg'] ?? '').trim(),
        publish_at: String(item['publishAt'] ?? '').slice(0, 10) || null,
        budget_amount: parseAmount(item['budgetAmount']),
        win_amount: parseAmount(item['winAmount']),
        created_at: now(),
      })
      .execute();
  }

  /** 手动补关联：更新索引行项目编号 + dataset item data.tenderNo */
  async updateProjectNo(datasetItemId: string, projectNo: string): Promise<boolean> {
    const drizzle = await this.db.getDb();
    const [row] = await drizzle
      .select()
      .from(apifyTenderItemTable)
      .where(eq(apifyTenderItemTable.dataset_item_id, datasetItemId))
      .limit(1)
      .execute();
    if (!row) return false;
    await drizzle
      .update(apifyTenderItemTable)
      .set({ tender_no: projectNo })
      .where(eq(apifyTenderItemTable.dataset_item_id, datasetItemId))
      .execute();
    // 同步 dataset item data（保留原 hash；全量重放前若清空 dataset 可避免旧行残留）
    const [itemRow] = await drizzle
      .select({ data: apifyDatasetItemTable.data })
      .from(apifyDatasetItemTable)
      .where(eq(apifyDatasetItemTable.id, datasetItemId))
      .limit(1)
      .execute();
    if (itemRow) {
      try {
        const data = JSON.parse(itemRow.data || '{}');
        data['tenderNo'] = projectNo;
        await drizzle
          .update(apifyDatasetItemTable)
          .set({ data: JSON.stringify(data) })
          .where(eq(apifyDatasetItemTable.id, datasetItemId))
          .execute();
      } catch { /* 忽略损坏 JSON */ }
    }
    return true;
  }

  /** 项目时间线：同项目编号的全部公告（按发布时间升序） */
  async projectTimeline(projectNo: string): Promise<any[]> {
    const drizzle = await this.db.getDb();
    const rows = await drizzle
      .select({
        idx: apifyTenderItemTable,
        data: apifyDatasetItemTable.data,
        attachments: sql<string>`(
          SELECT COALESCE(json_group_array(json_object('name', name, 'url', url, 'status', status)), '[]')
          FROM ${apifyAttachmentTable} WHERE ${apifyAttachmentTable.dataset_item_id} = ${apifyTenderItemTable.dataset_item_id}
        )`,
      })
      .from(apifyTenderItemTable)
      .leftJoin(apifyDatasetItemTable, eq(apifyTenderItemTable.dataset_item_id, apifyDatasetItemTable.id))
      .where(eq(apifyTenderItemTable.tender_no, projectNo))
      .orderBy(apifyTenderItemTable.publish_at, apifyTenderItemTable.created_at)
      .execute();
    return rows.map((r) => this.mapTimelineRow(r));
  }

  private mapTimelineRow(r: any) {
    return {
      datasetItemId: r.idx.dataset_item_id,
      crawlerId: r.idx.crawler_id,
      region: r.idx.region,
      title: r.idx.title,
      tenderNo: r.idx.tender_no,
      tenderType: r.idx.tender_type,
      publisher: r.idx.publisher,
      publishAt: r.idx.publish_at,
      budgetAmount: r.idx.budget_amount,
      winAmount: r.idx.win_amount,
      data: r.data ? (() => { try { return JSON.parse(r.data); } catch { return {}; } })() : {},
      attachments: r.attachments ? (() => { try { return JSON.parse(r.attachments); } catch { return []; } })() : [],
    };
  }

  /** 公告多维筛选（列索引查询 + join dataset item 取全量 data） */
  async queryItems(filter: TenderIndexFilter = {}): Promise<{ items: any[]; total: number }> {
    const drizzle = await this.db.getDb();
    const conditions: any[] = [];
    if (filter.crawlerId) conditions.push(eq(apifyTenderItemTable.crawler_id, filter.crawlerId));
    if (filter.tenderType) conditions.push(eq(apifyTenderItemTable.tender_type, filter.tenderType));
    if (filter.region) conditions.push(eq(apifyTenderItemTable.region, filter.region));
    if (filter.tenderNo) conditions.push(like(apifyTenderItemTable.tender_no, `%${filter.tenderNo}%`));
    if (filter.dateFrom) conditions.push(gte(apifyTenderItemTable.publish_at, filter.dateFrom));
    if (filter.dateTo) conditions.push(lt(apifyTenderItemTable.publish_at, filter.dateTo));
    if (filter.minAmount !== undefined) conditions.push(gte(apifyTenderItemTable.budget_amount, filter.minAmount));
    if (filter.maxAmount !== undefined) conditions.push(lt(apifyTenderItemTable.budget_amount, filter.maxAmount));
    if (filter.keyword) {
      conditions.push(
        or(
          like(apifyTenderItemTable.title, `%${filter.keyword}%`),
          like(apifyTenderItemTable.tender_no, `%${filter.keyword}%`),
          like(apifyTenderItemTable.publisher, `%${filter.keyword}%`),
        ),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const offset = filter.offset ?? 0;
    const limit = filter.limit ?? 20;

    const rows = await drizzle
      .select({
        idx: apifyTenderItemTable,
        data: apifyDatasetItemTable.data,
        attachments: sql<string>`(
          SELECT COALESCE(json_group_array(json_object('name', name, 'url', url, 'status', status)), '[]')
          FROM ${apifyAttachmentTable} WHERE ${apifyAttachmentTable.dataset_item_id} = ${apifyTenderItemTable.dataset_item_id}
        )`,
      })
      .from(apifyTenderItemTable)
      .leftJoin(apifyDatasetItemTable, eq(apifyTenderItemTable.dataset_item_id, apifyDatasetItemTable.id))
      .where(where)
      .orderBy(sql`COALESCE(${apifyTenderItemTable.publish_at}, '') DESC`, descCreated)
      .offset(offset)
      .limit(limit)
      .execute();
    const [countRow] = await drizzle
      .select({ cnt: sql<number>`COUNT(*)` })
      .from(apifyTenderItemTable)
      .where(where)
      .execute();
    return {
      items: rows.map((r) => this.mapTimelineRow(r)),
      total: Number(countRow?.cnt) ?? 0,
    };
  }

  /** Excel 台账导出（全标准字段 + 附件链接列） */
  async exportExcel(filter: TenderIndexFilter = {}): Promise<Buffer> {
    const { items } = await this.queryItems({ ...filter, limit: 5000, offset: 0 });
    const rows = items.map((it) => ({
      公告标题: it.title,
      公告类型: it.tenderType,
      发布平台: it.data.sourceOrg || it.data.sourceUrl || '',
      地区: it.region,
      发布时间: it.publishAt,
      原文链接: it.data.sourceUrl || '',
      项目编号: it.tenderNo,
      项目名称: it.data.projectName || '',
      采购单位: it.publisher,
      代理机构: it.data.agency || '',
      采购方式: it.data.procurementMethod || '',
      预算金额: it.data.budgetAmount ?? '',
      中标金额: it.data.winAmount ?? '',
      中标供应商: it.data.winSupplier || '',
      开标时间: it.data.bidOpenAt || '',
      公示期限: it.data.publicPeriod || '',
      行业分类: it.data.industry || '',
      附件链接: it.attachments.map((a: any) => a.url).join('\n'),
      正文摘要: String(it.data.content || '').slice(0, 200),
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, '招投标台账');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}

const descCreated = sql`${apifyTenderItemTable.created_at} DESC`;
