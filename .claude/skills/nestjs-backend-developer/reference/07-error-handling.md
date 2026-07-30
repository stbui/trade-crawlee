# 07 异常处理规范

## 1. 架构方案

使用**全局异常过滤器**统一捕获所有异常，分层清晰：

```
自定义异常（BusinessException）
  └─ 全局异常过滤器（AllExceptionsFilter）
       ├─ 过滤已知业务异常 → 返回定义好的错误码
       └─ 捕获未知异常 → 记录堆栈，返回 500 通用错误
```

## 2. 自定义业务异常

```typescript
// common/exceptions/business.exception.ts
export class BusinessException extends HttpException {
  constructor(code: number, message: string, status: HttpStatus = HttpStatus.BAD_REQUEST) {
    super({ error_code: code, msg: message }, status);
  }
}

// 使用
throw new BusinessException(4001, '用户不存在');
throw new BusinessException(4002, '邮箱已注册', HttpStatus.CONFLICT);
```

## 3. 统一响应格式

```json
// 成功
{ "error_code": 0, "data": { ... } }

// 业务异常
{ "error_code": 4001, "msg": "用户不存在" }

// 系统异常
{ "error_code": -1, "msg": "服务器内部错误" }
```

## 4. 抛出异常规则

```typescript
// ✅ 正确：使用业务异常
throw new BusinessException(4001, '用户不存在');

// ✅ 正确：使用 NestJS 内置异常（全局过滤器会自动处理）
throw new NotFoundException('资源不存在');
throw new BadRequestException('参数错误');
throw new UnauthorizedException('未登录');

// ❌ 禁止：裸抛 Error
throw new Error('用户不存在');  // 全局过滤器无法准确识别业务含义
```

## 5. 日志规则

| 类型 | 日志级别 | 是否打印堆栈 |
|------|---------|-------------|
| 业务异常（4xx） | Warning | 否 |
| 系统异常（500） | Error | 是 |
| 参数校验失败 | Verbose/Debug | 否 |

**禁止**在日志中打印：密码、Token、手机号、身份证号等敏感信息

## 6. Try-Catch 使用原则

- 仅在**事务、外部调用**等局部场景使用 try-catch
- 捕获后转换为业务异常重新抛出，**不要吞掉异常**（除非有明确的降级逻辑）
- Controller、Service 层的通用异常由全局过滤器兜底，不需要每处 try-catch

```typescript
// ✅ 正确：事务中的异常处理
async transfer(from: number, to: number, amount: number) {
  try {
    return await this.db.transaction(async (tx) => {
      // ... 转账逻辑
    });
  } catch (err) {
    throw new BusinessException(5001, '转账失败，请重试');
  }
}

// ❌ 禁止：空 catch 吞异常
try {
  await this.userService.create(dto);
} catch (err) {
  // 什么也不做 — 错误被静默吞掉了
}
```

## 7. 禁止行为

- 多处零散自定义错误返回（不统一走全局过滤器）
- 直接返回原始 Error message 给前端
- 堆栈信息暴露到生产环境响应体
- 在 Controller 层 try-catch 全部异常