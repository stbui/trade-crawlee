# 05 TypeScript 规范

## 1. tsconfig 强制配置

```json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true
  }
}
```

## 2. 类型约束

- **禁止使用 `any`**：无法确定类型时优先使用 `unknown` + 类型守卫缩小范围
- **函数显式声明返回类型**：简单箭头函数（单行表达式）除外
- **interface 描述数据结构**：`type` 用于联合类型、工具类型、元组
- **常量枚举**：优先 `enum`；简单字面量集合使用 `as const`

```typescript
// ✅ 正确
interface User {
  id: number;
  name: string;
}
type Result<T> = { success: true; data: T } | { success: false; error: string };

// ❌ 禁止
interface User {
  [key: string]: any; // 滥用索引签名 + any
}
```

## 3. 类型守卫与收敛

```typescript
// ✅ 正确：unknown + 类型守卫
function parseUserId(input: unknown): number {
  if (typeof input === 'number' && input > 0) return input;
  if (typeof input === 'string') {
    const n = parseInt(input, 10);
    if (!isNaN(n) && n > 0) return n;
  }
  throw new BadRequestException('无效的用户ID');
}
```

## 4. Promise & Async

- 异步方法统一返回 `Promise<T>`，使用 `async/await` 风格
- 禁止不 await 的悬空 Promise（若确实不需要等待，显式 `void` 标注意图）
- 禁止 `.then` / `.catch` 嵌套，统一使用 `try-catch` + `await`

```typescript
// ✅ 正确
async function process(): Promise<void> {
  try {
    const result = await someAsyncWork();
    // 处理结果
  } catch (err) {
    throw new BusinessException(5000, '处理失败');
  }
}

// ⚠️ 允许：明确不需要等待
void fireAndForgetTask();
```

## 5. 泛型

```typescript
// ✅ 正确：泛型约束
interface Repository<T extends { id: unknown }> {
  findById(id: T['id']): Promise<T | null>;
  save(entity: T): Promise<T>;
}

// ✅ 正确：工具类型
type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
```

## 6. 可选与空值

- `strictNullChecks` 已开启，明确区分 `T | undefined` / `T | null`
- 可选属性使用 `?` 语法而非 `| undefined`
- 空数组用 `[]` 而非 `null`

```typescript
// ✅ 正确
interface QueryParams {
  keyword?: string;           // 可选，不存在时为 undefined
  status: string | null;      // 明确可为 null
  tags: string[];             // 空列表用 []
}
```

## 7. 导入导出

- 优先**具名导出**（`export const` / `export function`）
- 默认导出仅用于 Controller / Service 等 NestJS 装饰类
- 避免 `export * from` 导致的命名冲突，推荐明确列出导出项

## 8. 禁止行为

- 大面积使用 `// @ts-ignore` 或 `// @ts-nocheck`
- 使用 `var`（统一 `const` / `let`）
- 基于隐式 any 的类型推导依赖
- 在 DTO、实体、API 参数中使用 `any`