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

Actor 是基于 Crawlee 框架的 TypeScript 爬虫/自动化脚本。

## 代码规范
- 使用 ES module 语法 (import/export)
- 入口文件导出默认异步函数: export default async function main(input: Record<string, unknown>) { ... }
- 使用 Crawlee 的 CheerioCrawler 或 PlaywrightCrawler
- 启动 URL 从 input.startUrls 获取
- 采集结果通过 await Dataset.pushData() 存储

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
其中 code 是完整的 TypeScript 源码，inputSchema 是 JSON Schema，explanation 是中文说明。`;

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
