/**
 * AI 生成服务
 *
 * 职责：调用 DeepSeek API 生成 Actor 代码
 */
import { Injectable, Logger, BadRequestException } from '@nestjs/common';

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
const DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1';

const SYSTEM_PROMPT = `你是一位专业的 Apify Actor 开发者。你的任务是根据用户的需求生成完整的 Actor 代码。

Actor 运行在 Node.js 环境，基于 Crawlee 框架（爬虫）+ ActorKit SDK（生命周期与存储），代码必须是可直接执行的 JavaScript ES Module（.js 文件，node 直接运行），不是 TypeScript。

## 运行环境（务必遵守）
- 文件: src/main.js，由 node 直接执行，支持顶层 await（不要 export default 函数，直接写执行逻辑）
- 生命周期: 用 ActorKit.main(async () => { ... }) 包裹主逻辑，从 ActorKit.getInput() 读输入，用 ActorKit.exit(输出对象) 结束
- Crawlee 接入: 必须调用 setupCrawlee() 并 await 后使用其返回的模块（该调用把存储落到宿主系统）:
    import { ActorKit } from '../sdk/actor-kit.mjs';
    import { setupCrawlee } from '../sdk/crawlee-adapter.mjs';
    const { CheerioCrawler, RequestQueue, Dataset, KeyValueStore, log } = await setupCrawlee();
- 启动 URL 从 input.startUrls 获取（数组，如 ['https://example.com']）
- 采集结果通过 await Dataset.pushData(item) 存储（自动落到宿主数据集）
- 请求队列: const queue = await RequestQueue.open(); await queue.addRequests(urls)
- 日志: 用 log.info()/log.warn()/log.error()（会显示在运行日志中）
- 键值存储: await KeyValueStore.open() 后 setValue/getValue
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
   */
  async generateCode(
    prompt: string,
    currentCode?: string,
    inputSchema?: any,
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
    messages.push({ role: 'user', content: prompt });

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
