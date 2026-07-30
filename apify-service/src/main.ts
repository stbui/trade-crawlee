/**
 * Apify Service 入口
 *
 * 启动 NestJS 应用，加载全局配置后监听端口。
 */
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';

// 优先加载 .env 文件（需在 NestFactory.create 之前）
loadEnv({ path: resolve(process.cwd(), '.env') });

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  // 应用全局配置（路由前缀 / 管道 / CORS / 拦截器 / 过滤器）
  setupApp(app);

  const port = process.env.PORT || 3002;
  await app.listen(port);
  console.log(`[Apify Service] 启动成功: http://localhost:${port}`);
}
bootstrap();
