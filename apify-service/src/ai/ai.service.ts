/**
 * AI 生成服务
 *
 * 职责：调用 DeepSeek API 生成 Actor 代码
 */
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { fetchPageStructure } from './page-extractor';

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
const DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1';

const SYSTEM_PROMPT = `你是一位专业的 Apify Actor 开发者。你的任务是根据用户的需求生成完整的 Actor 代码。

Actor 运行在 Node.js 环境，基于官方 apify SDK（生命周期与存储）+ Crawlee 框架（爬虫），代码必须是可直接执行的 JavaScript ES Module（.js 文件，node 直接运行），不是 TypeScript。

## 运行环境（务必遵守）
- 文件: src/main.js，由 node 直接执行，支持顶层 await（不要 export default 函数，直接写执行逻辑）
- 生命周期: 用 Actor.main(async () => { ... }) 包裹主逻辑（自动完成初始化与清理），从 await Actor.getInput() 读输入
- 官方 API（存储自动落到宿主平台，运行时会注入平台环境变量，无需任何手动配置）:
    import { Actor, Dataset, KeyValueStore, RequestQueue, log } from 'apify';
    import { CheerioCrawler, PlaywrightCrawler, ProxyConfiguration } from 'crawlee';
- 启动 URL 从 input.startUrls 获取（数组，如 ['https://example.com']）
- 采集结果通过 await Dataset.pushData(item) 存储（自动落到宿主数据集）
- 请求队列: const queue = await Actor.openRequestQueue(); await queue.addRequests(urls)
- 日志: 用 log.info()/log.warn()/log.error()（会显示在运行日志中）
- 键值存储: const store = await Actor.openKeyValueStore(); await store.setValue(key, value) / getValue(key)
- 输出: 结束时用 await Actor.setValue('OUTPUT', 结果对象) 写入运行输出（宿主会回填到运行记录）
- 失败重试由 crawlee 自动处理，无需自己捕获异常

## 代码规范
- 纯 JavaScript ES Module，不要任何 TypeScript 类型标注
- 使用 CheerioCrawler（HTML 采集，requestHandler 里 $ 是 cheerio 实例）或 PlaywrightCrawler（浏览器自动化）
- maxRequestsPerCrawl 设为合理上限（默认 100）

## Input Schema 规范
- 必须是 JSON Schema 格式 (draft-07)
- 至少包含 startUrls 字段
- 使用驼峰命名

## 输出格式
你必须在回复末尾输出一个 JSON 代码块:
\`\`\`json
{
  "code": "...",
  "inputSchema": { ... },
  "explanation": "..."
}
\`\`\`
其中 code 是完整的可直接运行的 main.js 源码（含 import 语句），inputSchema 是 JSON Schema，explanation 是中文说明。`;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  /**
   * 调用 DeepSeek API 生成 Actor 代码
   *
   * @param targetUrl 目标网页地址：提供时服务端先抓取页面分析结构，再基于真实结构生成代码
   */
  async generateCode(
    prompt: string,
    currentCode?: string,
    inputSchema?: any,
    targetUrl?: string,
  ): Promise<{
    code: string;
    inputSchema: any;
    explanation: string;
    raw: string;
  }> {
    if (!prompt) throw new BadRequestException('缺少 prompt 参数');
    if (!DEEPSEEK_API_KEY) throw new BadRequestException('未配置 DEEPSEEK_API_KEY 环境变量');

    const messages: any[] = [{ role: 'system', content: SYSTEM_PROMPT }];
    if (currentCode) {
      const schemaPart = inputSchema
        ? `\n当前 Input Schema:\n\`\`\`json\n${JSON.stringify(inputSchema)}\n\`\`\``
        : '';
      messages.push({
        role: 'user',
        content: `这是当前的 Actor 代码，请参考：\n\`\`\`typescript\n${currentCode}\n\`\`\`${schemaPart}`,
      });
    }

    // 目标 URL 流程：服务端抓取页面结构后强化 prompt
    let userPrompt = prompt;
    if (targetUrl) {
      const structure = await fetchPageStructure(targetUrl);
      userPrompt = [
        `请为以下目标网页生成 Crawlee 采集代码：`,
        ``,
        `目标 URL: ${structure.url}`,
        `最终 URL: ${structure.finalUrl}`,
        ``,
        `服务端已抓取该页面，以下是页面结构分析（JSON）：`,
        '```json',
        JSON.stringify(structure, null, 2),
        '```',
        ``,
        `要求：`,
        `1. 启动 URL 必须通过 input.startUrls 读取（数组），并在 inputSchema 中把 startUrls 的默认值设为 ["${structure.url}"]`,
        `2. 提取字段/选择器必须与页面结构分析中的真实内容（标题、列表、表格、链接、文本块等）匹配`,
        `3. 若页面存在列表或分页结构，请生成对应的列表提取与翻页逻辑`,
      ].join('\n');
    }

    messages.push({ role: 'user', content: userPrompt });

    const response = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages,
        temperature: 0.3,
        max_tokens: 8192,
        stream: false,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new BadRequestException(`AI 服务请求失败: ${errText}`);
    }

    const result = await response.json();
    const content = result.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        return {
          code: parsed.code || '',
          inputSchema: parsed.inputSchema || {},
          explanation: parsed.explanation || '',
          raw: content,
        };
      } catch {
        /* JSON 解析失败，返回原始内容 */
      }
    }
    return { code: '', inputSchema: {}, explanation: '', raw: content };
  }
}
