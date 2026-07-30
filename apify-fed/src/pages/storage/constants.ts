/**
 * 存储模块共享常量
 */

/** 数据集导出格式列表 */
export const EXPORT_FORMATS = [
  { key: 'csv', label: 'CSV' },
  { key: 'json', label: 'JSON' },
  { key: 'jsonl', label: 'JSONL' },
  { key: 'html', label: 'HTML' },
  { key: 'xml', label: 'XML' },
  { key: 'xlsx', label: 'XLSX' },
] as const;

/** 导出格式 key 类型 */
export type ExportFormat = (typeof EXPORT_FORMATS)[number]['key']
