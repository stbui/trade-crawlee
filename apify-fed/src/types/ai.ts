/** AI 生成请求类型（与 apify-service/src/ai/ai.dtos.ts 对应） */
export interface AiGenerateRequest {
  currentCode?: string;
  prompt: string;
  inputSchema?: Record<string, unknown>;
  /** 目标网页地址：提供时服务端先抓取页面分析结构，再生成匹配的采集代码 */
  targetUrl?: string;
}

/** AI 生成响应类型（与 apify-service/src/ai/ai.service.ts 对应） */
export interface AiGenerateResponse {
  code: string;
  inputSchema: Record<string, unknown>;
  explanation: string;
  raw: string;
}
