/**
 * AI 生成控制器
 *
 * 前缀: api/ai
 */
import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AiService } from './ai.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /** POST /api/ai/generate — AI 生成 Actor 代码 */
  @Post('generate')
  @UseGuards(JwtAuthGuard)
  async generate(
    @Body() body: { currentCode?: string; prompt: string; inputSchema?: any },
  ) {
    return this.aiService.generateCode(body.prompt, body.currentCode, body.inputSchema);
  }
}
