# 09 Drizzle ORM 开发规范

## 1. 基础约定

1. 统一使用 Drizzle ORM，禁止手写大量原生 SQL
2. 不封装自定义 Repository 模式，直接使用 drizzle 实例
3. Schema 文件统一放置在 `database/schema.ts`（单表多可拆分至 `database/schema/` 目录）

## 2. Schema 定义

```typescript
// database/schema.ts
import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  status: text('status', { enum: ['active', 'inactive', 'banned'] }).default('active'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => ({
  emailIdx: index('idx_users_email').on(table.email),
  statusIdx: index('idx_users_status').on(table.status),
}));
```

### Schema 设计原则

| 项目 | 规范 |
|------|------|
| 主键 | 自增 integer 或 bigint |
| 时间字段 | ISO 8601 字符串（推荐 UTC） |
| 金额字段 | 整数（分）存储，避免浮点精度问题 |
| 枚举 | 使用 `text` + `{ enum: [...] }`，不使用 numeric |
| 索引 | 查询频繁字段必须建索引，联合索引按最左前缀原则 |

## 3. 查询规范

```typescript
// 单表查询
const result = await db.select().from(users).where(eq(users.id, userId)).limit(1);

// 关联查询（避免 N+1）
const result = await db
  .select()
  .from(users)
  .leftJoin(profiles, eq(users.id, profiles.userId));

// 分页
const list = await db
  .select()
  .from(users)
  .where(eq(users.status, 'active'))
  .limit(pageSize)
  .offset((page - 1) * pageSize);
```

## 4. 事务

```typescript
// 事务统一在 Service 层开启
await db.transaction(async (tx) => {
  const [user] = await tx.insert(users).values(data).returning();
  await tx.insert(profiles).values({ userId: user.id, ...profileData });
});
```

## 5. 迁移

- 使用 `drizzle-kit generate` 生成迁移文件
- 使用 `drizzle-kit push` 推送 schema 到数据库（开发环境）
- 禁止手动修改数据库表结构

## 6. 禁止行为

- 在 Controller 直接执行数据库查询
- 不做参数化查询直接拼接 SQL 字符串
- 在循环中串行查询数据库（N+1）
- 把 schema 分散在各业务模块中
- 在事务中混用 `db.` 和 `tx.`