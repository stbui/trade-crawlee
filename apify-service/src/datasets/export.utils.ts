/**
 * 数据集导出工具函数
 *
 * 支持 JSON / CSV / JSONL / HTML / XML / XLSX 六种导出格式
 */

import { Response } from 'express';

function escapeCsv(v: string): string {
  if (
    v.includes(',') ||
    v.includes('"') ||
    v.includes('\n') ||
    v.includes('\r')
  ) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function toCsv(items: any[], fields?: string[]): string {
  if (items.length === 0) return '';
  const keys = fields?.length
    ? fields
    : Array.from(new Set(items.flatMap((it) => Object.keys(it.data || it))));
  const lines: string[] = [];
  lines.push(keys.map(escapeCsv).join(','));
  for (const item of items) {
    const row = keys.map((h: string) => {
      const val = item.data?.[h] ?? item[h];
      if (val === null || val === undefined) return '';
      if (typeof val === 'object') return escapeCsv(JSON.stringify(val));
      return escapeCsv(String(val));
    });
    lines.push(row.join(','));
  }
  return '﻿' + lines.join('\n');
}

function toJsonl(items: any[], fields?: string[]): string {
  return items
    .map((it) => {
      const data = it.data || it;
      if (!fields?.length) return JSON.stringify(data);
      const obj: Record<string, unknown> = {};
      fields.forEach((f) => {
        obj[f] = data[f];
      });
      return JSON.stringify(obj);
    })
    .join('\n');
}

function toHtml(items: any[], datasetName: string, fields?: string[]): string {
  const keys = fields?.length
    ? fields
    : Array.from(new Set(items.flatMap((it) => Object.keys(it.data || it))));
  const head = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(datasetName)}</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:24px;color:#171717}
h1{font-size:18px;margin:0 0 12px}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{border:1px solid #e6e8ea;padding:6px 10px;text-align:left;vertical-align:top}
th{background:#f5f5f5;font-weight:600}tr:nth-child(even) td{background:#fafafa}
td img{max-width:120px;max-height:80px;object-fit:cover;border-radius:4px}
a{color:#246dff;text-decoration:none}</style></head><body>
<h1>${esc(datasetName)} — ${items.length} items</h1>
<table><thead><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>`;
  const rows = items
    .map((it) => {
      const data = it.data || it;
      const tds = keys
        .map((k: string) => {
          const v = data[k];
          if (v === null || v === undefined) return '<td></td>';
          if (
            typeof v === 'string' &&
            /^https?:\/\/.*\.(jpg|jpeg|png|gif|webp|svg)(\?|$)/i.test(v)
          ) {
            return `<td><a href="${esc(v)}" target="_blank" rel="noopener"><img src="${esc(v)}" loading="lazy"></a></td>`;
          }
          if (typeof v === 'string' && /^https?:\/\//i.test(v)) {
            return `<td><a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a></td>`;
          }
          if (typeof v === 'object')
            return `<td><code>${esc(JSON.stringify(v))}</code></td>`;
          return `<td>${esc(String(v))}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');
  return head + rows + '</tbody></table></body></html>';
}

function toXml(items: any[], datasetName: string, fields?: string[]): string {
  const keys = fields?.length
    ? fields
    : Array.from(new Set(items.flatMap((it) => Object.keys(it.data || it))));
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<dataset name="${esc(datasetName)}" count="${items.length}">\n`;
  items.forEach((it, i) => {
    const data = it.data || it;
    const childs = keys
      .map((k: string) => {
        const v = data[k];
        if (v === null || v === undefined) return `  <${k} />`;
        if (typeof v === 'object')
          return `  <${k}><![CDATA[${JSON.stringify(v)}]]></${k}>`;
        return `  <${k}>${esc(String(v))}</${k}>`;
      })
      .join('\n');
    xml += ` <item index="${i}">\n${childs}\n </item>\n`;
  });
  xml += '</dataset>\n';
  return xml;
}

function toXlsx(items: any[], datasetName: string, fields?: string[]): Buffer {
  const keys = fields?.length
    ? fields
    : Array.from(new Set(items.flatMap((it) => Object.keys(it.data || it))));
  let xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#F0F0F0" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="${esc(datasetName)}">
  <Table>
   <Row ss:StyleID="Header">${keys.map((k: string) => `<Cell><Data ss:Type="String">${esc(k)}</Data></Cell>`).join('')}</Row>`;
  items.forEach((it) => {
    const data = it.data || it;
    const cells = keys
      .map((k: string) => {
        const v = data[k];
        if (v === null || v === undefined)
          return '<Cell><Data ss:Type="String"></Data></Cell>';
        if (typeof v === 'number')
          return `<Cell><Data ss:Type="Number">${v}</Data></Cell>`;
        const str = typeof v === 'object' ? JSON.stringify(v) : String(v);
        return `<Cell><Data ss:Type="String">${esc(str)}</Data></Cell>`;
      })
      .join('');
    xml += `\n   <Row>${cells}</Row>`;
  });
  xml += '\n  </Table>\n </Worksheet>\n</Workbook>';
  return Buffer.from(xml, 'utf-8');
}

function setDownloadHeaders(res: Response, filename: string) {
  const encoded = encodeURIComponent(filename);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${encoded}"; filename*=UTF-8''${encoded}`,
  );
  res.setHeader('Cache-Control', 'no-cache');
}

export function downloadDataset(
  items: any[],
  dataset: any,
  format: string,
  fields: string[] | undefined,
  res: Response,
) {
  const fmt = format.toLowerCase();
  const safeName = (dataset.name || 'export').replace(/[^\w一-龥\-_.]/g, '_');

  switch (fmt) {
    case 'csv': {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      setDownloadHeaders(res, `${safeName}.csv`);
      res.send(toCsv(items, fields));
      break;
    }
    case 'jsonl': {
      res.setHeader('Content-Type', 'application/x-ndjson');
      setDownloadHeaders(res, `${safeName}.jsonl`);
      res.send(toJsonl(items, fields));
      break;
    }
    case 'html': {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      setDownloadHeaders(res, `${safeName}.html`);
      res.send(toHtml(items, dataset.name, fields));
      break;
    }
    case 'xml': {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      setDownloadHeaders(res, `${safeName}.xml`);
      res.send(toXml(items, dataset.name, fields));
      break;
    }
    case 'xlsx': {
      res.setHeader('Content-Type', 'application/vnd.ms-excel');
      setDownloadHeaders(res, `${safeName}.xlsx`);
      res.send(toXlsx(items, dataset.name, fields));
      break;
    }
    case 'json':
    default: {
      const filtered = fields?.length
        ? items.map((it: any) =>
            Object.fromEntries(fields.map((f) => [f, it.data?.[f]])),
          )
        : items.map((i: any) => i.data ?? i);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      setDownloadHeaders(res, `${safeName}.json`);
      res.json(filtered);
      break;
    }
  }
}
