/**
 * 通用采集模块
 *
 * 职责：提供配置驱动的通用采集能力，无需自定义代码。
 * 支持 HTTP API、HTML 页面、浏览器三种采集模式。
 * 由 Run 模块在检测到 Actor 为采集类型时调用。
 */
import { Module } from '@nestjs/common';
import { ScraperService } from './scraper.service';

@Module({
  providers: [ScraperService],
  exports: [ScraperService],
})
export class ScraperModule {}
