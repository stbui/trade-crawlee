/**
 * 种子脚本：创建扬州市医疗保障局信息公开采集器 Actor
 *
 * 直接使用 Drizzle ORM 操作数据库，不依赖 NestJS 完整 DI 容器。
 *
 * 运行方式：
 *   cd apify-service && npx tsx seed/create-yz-scraper.ts
 *
 * 前置条件：
 *   - 数据库文件已存在（backend/data/app.db）
 *   - 已执行 drizzle-kit push 初始化表结构
 */

import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
loadEnv({ path: resolve(process.cwd(), '.env') });

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as schema from '../src/database/schema';

// ==================== 数据库连接 ====================

const dbPath = process.env.APIFY_DB_PATH || resolve(process.cwd(), '..', 'backend', 'data', 'app.db');
const isTurso = !!process.env.TURSO_DATABASE_URL;

const client = isTurso
  ? createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN,
    })
  : createClient({ url: `file:${dbPath}` });

const db = drizzle(client, { schema });

// ==================== 工具函数 ====================

function uid(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return 'a' + Array.from({ length: 23 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function now(): string {
  return new Date().toISOString();
}

// ==================== 主流程 ====================

async function bootstrap() {
  // 读取采集器源码
  const sourceCodePath = path.join(__dirname, 'actors/yz-city-gov/main.js');
  if (!fs.existsSync(sourceCodePath)) {
    console.error(`错误：采集器源码文件不存在: ${sourceCodePath}`);
    process.exit(1);
  }
  const sourceCode = fs.readFileSync(sourceCodePath, 'utf-8');
  console.log(`✅ 采集器源码已读取: ${sourceCode.length} 字符`);

  // 创建 Actor 记录
  const id = uid();
  const ts = now();

  const runConfig = {
    timeoutSec: 600,
    maxRetries: 3,
    retryIntervalMs: 5000,
    maxConcurrency: 1,
    memoryLimitMb: 512,
    type: 'module',
    dependencies: {
      'axios': '^1.7.0',
      'cheerio': '^1.0.0',
      'iconv-lite': '^0.6.3',
    },
  };

  const inputSchema = {
    type: 'object',
    properties: {
      listUrl: { type: 'string', description: '列表页 URL，默认扬州市医保局通知公告页面', default: '/ybj/0201/zwgk_right.shtml' },
      startPage: { type: 'number', description: '起始页码', default: 1, minimum: 1 },
      endPage: { type: 'number', description: '结束页码，默认只采集第 1 页', default: 1, minimum: 1 },
      maxItems: { type: 'number', description: '最大采集条目数', default: 50, minimum: 1 },
      detailDelay: { type: 'number', description: '详情页请求间隔（毫秒）', default: 800, minimum: 200 },
      listDelay: { type: 'number', description: '列表页请求间隔（毫秒）', default: 1200, minimum: 500 },
      timeout: { type: 'number', description: 'HTTP 请求超时（毫秒）', default: 30000 },
    },
    required: [],
  };

  const outputSchema = {
    type: 'object',
    properties: {
      title: { type: 'string', description: '文章标题' },
      publishDate: { type: 'string', description: '发布日期' },
      source: { type: 'string', description: '来源' },
      content: { type: 'string', description: '正文内容' },
      summary: { type: 'string', description: '内容摘要（前 200 字）' },
      indexNumber: { type: 'string', description: '索引号' },
      category: { type: 'string', description: '分类' },
      department: { type: 'string', description: '发文机关/部门' },
      sourceUrl: { type: 'string', description: '原文链接' },
      listPage: { type: 'string', description: '来源列表页' },
      scrapedAt: { type: 'string', description: '采集时间' },
    },
  };

  await db.insert(schema.apifyActorTable).values({
    id,
    name: '扬州市医疗保障局-信息公开采集',
    description: '采集扬州市医疗保障局政府信息公开（通知公告）页面的列表和详情内容。' +
      '支持分页采集、详情页字段提取（标题、日期、来源、正文、索引号、发文机关等）。',
    category: 'scraper',
    icon: 'FileSearchOutlined',
    tags: JSON.stringify(['政府信息', '医疗保障', '扬州', '信息公开', '通知公告']),
    source_type: 'script',
    source_code: sourceCode,
    input_schema: JSON.stringify(inputSchema),
    output_schema: JSON.stringify(outputSchema),
    dataset_schema: '{}',
    run_config: JSON.stringify(runConfig),
    http_template: '{}',
    status: 'active',
    version: 1,
    total_runs: 0,
    is_public: 0,
    created_by: 'system',
    created_at: ts,
    updated_at: ts,
  }).execute();

  console.log('');
  console.log('✅ Actor 创建成功！');
  console.log(`   ID:      ${id}`);
  console.log(`   名称:    扬州市医疗保障局-信息公开采集`);
  console.log(`   版本:    1`);
  console.log(`   状态:    active`);
  console.log('');
  console.log('后续操作：');
  console.log(`  1. 构建（安装依赖）:`);
  console.log(`     curl -X POST http://localhost:3002/api/apify/actors/${id}/builds \\`);
  console.log(`       -H "Authorization: Bearer <token>"`);
  console.log('');
  console.log(`  2. 运行（采集 1-3 页，最多 30 条）:`);
  console.log(`     curl -X POST http://localhost:3002/api/apify/actors/${id}/runs \\`);
  console.log(`       -H "Authorization: Bearer <token>" \\`);
  console.log(`       -H "Content-Type: application/json" \\`);
  console.log(`       -d '{"input":{"endPage":3,"maxItems":30}}'`);
  console.log('');
  console.log(`  3. 查看结果:`);
  console.log(`     curl http://localhost:3002/api/apify/actors/${id}`);

  client.close();
}

bootstrap().catch((err) => {
  console.error('❌ 种子脚本执行失败:', err);
  process.exit(1);
});
