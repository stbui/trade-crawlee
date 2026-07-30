# 14 跨服务 HTTP 客户端规范

## 1. 基础

使用 NestJS `HttpService`（基于 Axios）封装统一 HTTP 客户端，集中配置：
- 超时时间
- 请求/响应头
- 请求日志（脱敏）
- 重试机制
- 错误转换

## 2. 统一封装模式

```typescript
// common/services/http-client.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { catchError, timeout, retry, Observable } from 'rxjs';
import { AxiosRequestConfig } from 'axios';

@Injectable()
export class HttpClientService {
  private readonly logger = new Logger(HttpClientService.name);
  private readonly defaultTimeout = 8000;

  constructor(private readonly httpService: HttpService) {}

  get<T>(url: string, config?: AxiosRequestConfig): Observable<T> {
    return this.httpService.get<T>(url, { timeout: this.defaultTimeout, ...config }).pipe(
      retry(1),  // 失败重试 1 次
      timeout(this.defaultTimeout + 1000),
      catchError((err) => {
        this.logger.error(`HTTP GET 失败: ${url} - ${err.message}`);
        throw new BusinessException(6001, `外部服务调用失败: ${url}`);
      }),
    );
  }

  post<T>(url: string, data: unknown, config?: AxiosRequestConfig): Observable<T> {
    return this.httpService.post<T>(url, data, { timeout: this.defaultTimeout, ...config }).pipe(
      retry(1),
      timeout(this.defaultTimeout + 1000),
      catchError((err) => {
        this.logger.error(`HTTP POST 失败: ${url} - ${err.message}`);
        throw new BusinessException(6001, `外部服务调用失败: ${url}`);
      }),
    );
  }
}
```

## 3. 使用位置

- 仅在 **Service 内部** 调用 HttpService/HttpClientService
- Controller 禁止直接发起外部 HTTP 请求
- 统一通过封装后的服务调用，不直接使用 axios 实例

## 4. 异常处理

外部服务报错统一转换为本地业务异常：

```typescript
// ✅ 正确
catchError((err) => {
  throw new BusinessException(6001, '外部服务暂不可用，请稍后重试');
});

// ❌ 禁止：直接将原始 axios 错误抛给上层
catchError((err) => { throw err; });
```

## 5. 安全

- 外部服务地址、密钥全部通过环境变量 + ConfigService 注入
- 禁止在代码中硬编码第三方接口地址
- 请求日志中自动脱敏 URL 中的 token、secret 等参数

## 6. 禁止行为

- 硬编码第三方接口地址
- 不设置超时时间（默认至少 8000ms）
- 在 Controller 中直接调用 httpService
- 外部调用不做错误转换，原始错误信息暴露到前端