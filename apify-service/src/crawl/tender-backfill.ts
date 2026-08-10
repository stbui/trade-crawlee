/**
 * 招投标垂直回填：存量公共资源交易/政采爬虫标记 template_id='tender' + 地区
 *
 * parse 侧 tender 台账索引写入由 httpTemplate.templateId === 'tender' 触发
 * （parse.service.ts），gov 站点总览 scenario 列也直接读 crawler.template_id。
 * 幂等：仅当 template_id 与 region 均为空时写入，不覆盖模板建站/用户后续修改。
 * 在 database.service.ts 启动时执行（与 crawler-migration 同处）。
 *
 * 等价 sqlite3 手动执行：
 *   sqlite3 data/app.db "UPDATE apify_crawler SET template_id='tender', region='永州市'   WHERE name='永州公共资源交易中心'   AND template_id='' AND region='';
 *   UPDATE apify_crawler SET template_id='tender', region='郴州市'   WHERE name='郴州市公共资源交易中心' AND template_id='' AND region='';
 *   UPDATE apify_crawler SET template_id='tender', region='张家界市' WHERE name='张家界市公共资源交易中心' AND template_id='' AND region='';
 *   UPDATE apify_crawler SET template_id='tender', region='衡阳市'   WHERE name='衡阳市公共资源交易中心' AND template_id='' AND region='';
 *   UPDATE apify_crawler SET template_id='tender', region='长沙市'   WHERE name='长沙'                        AND template_id='' AND region='';
 *   UPDATE apify_crawler SET template_id='tender', region='湖南省'   WHERE name='湖南政府采购监管平台'        AND template_id='' AND region='';"
 */
import type { Client } from '@libsql/client';

export interface TenderBackfillRow {
  name: string;
  region: string;
}

/** 招投标垂直存量站点：name 精确匹配（长沙那行 name 就是「长沙」，勿用 LIKE 模糊） */
export const TENDER_BACKFILL_ROWS: TenderBackfillRow[] = [
  { name: '永州公共资源交易中心', region: '永州市' },
  { name: '郴州市公共资源交易中心', region: '郴州市' },
  { name: '张家界市公共资源交易中心', region: '张家界市' },
  { name: '衡阳市公共资源交易中心', region: '衡阳市' },
  { name: '长沙', region: '长沙市' },
  { name: '湖南政府采购监管平台', region: '湖南省' },
];

/** 幂等回填，返回实际更新行数 */
export async function backfillTenderTemplate(client: Client): Promise<number> {
  let updated = 0;
  for (const row of TENDER_BACKFILL_ROWS) {
    const res = await client.execute(
      `UPDATE apify_crawler SET template_id = 'tender', region = ?, updated_at = ?
       WHERE name = ? AND template_id = '' AND region = ''`,
      [row.region, new Date().toISOString(), row.name],
    );
    updated += Number(res.rowsAffected ?? 0);
  }
  return updated;
}
