# 11 安全与认证规范

## 1. 密码策略

- 加密算法：**Argon2id**（使用 `argon2` 包）
- 禁止使用：bcrypt、md5、sha256、明文存储

### 推荐实现

```typescript
// common/utils/crypto.util.ts
import * as argon2 from 'argon2';

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,    // 19 MiB
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
```

## 2. Token 会话

1. JWT Token 存放于 **HttpOnly + Secure Cookie**，禁止 localStorage 存储
2. 设置合理过期时间（如 AccessToken 15 分钟，RefreshToken 7 天）
3. Cookie 配置：

```typescript
res.cookie('access_token', token, {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: 15 * 60 * 1000,  // 15 分钟
  path: '/',
});
```

## 3. 鉴权体系

- 使用 Nest Guard 统一管理认证与权限校验
- RBAC 权限模型：角色 → 权限标识（如 `users:read`、`users:write`）
- 路由粒度控制：`@RequirePermissions('users:read')` 装饰器
- Guard 执行顺序：认证 → 权限

```typescript
// 控制器级别使用
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('users:read')
@Get()
findAll() { ... }
```

## 4. 输入安全

- 所有外部输入必须经过 class-validator 校验
- 使用 `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` 自动过滤多余字段
- 防止 SQL 注入：使用 Drizzle ORM 参数化查询，禁止字符串拼接
- XSS 基础防护：用户输入在存储前不做转义，渲染端（前端）负责转义

## 5. 日志约束

禁止打印以下信息：
- 密码（任何形式的密码）
- 完整 JWT Token
- 身份证号
- 手机号
- 银行卡号
- 密钥、Secret

```typescript
// ✅ 正确：脱敏日志
this.logger.log(`用户登录成功: userId=${user.id}`);

// ❌ 禁止：明文日志
this.logger.log(`用户登录成功: token=${token}, phone=${user.phone}`);
```

## 6. 禁止行为

- 明文存储密码
- Token 放入响应 Body 返回给前端存储在 localStorage
- 权限硬编码在代码中（应从数据库或配置中心读取）
- 使用 `process.env.JWT_SECRET` 前不做校验（应通过 ConfigService + 校验）
- 内部接口不加任何鉴权直接暴露