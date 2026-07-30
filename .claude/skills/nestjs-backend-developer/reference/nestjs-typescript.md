# NestJS 配套 TS 补充规范

## 1. 依赖注入

1. 全部使用**构造函数注入**，禁止手动 `new Service()` 或 `new Repository()`
2. 不需要使用 `@Inject()` 装饰器，除非是自定义 Token 或非类 Provider
3. 注入的依赖只在构造函数的 `private readonly` 参数中声明，不要重复赋值

```typescript
// ✅ 正确
@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly logger: Logger,
  ) {}
}

// ❌ 禁止
@Injectable()
export class UserService {
  private userRepository: UserRepository;

  constructor(userRepo: UserRepository) {
    this.userRepository = userRepo;  // 多余
  }
}
```

## 2. 装饰器顺序

保持统一顺序：

```typescript
@ApiTags('用户管理')       // 1. Swagger 分组
@Controller('users')       // 2. 路由前缀
export class UserController {
  // ...
}
```

方法级别的装饰器顺序：

```typescript
@Post()                    // 1. HTTP 方法
@UseGuards(JwtAuthGuard)   // 2. 守卫
@ApiOperation({...})       // 3. Swagger
async create(@Body() dto: CreateUserDto) { ... }
```

## 3. 泛型封装

通用分页、通用响应等模式应抽取公共泛型类型：

```typescript
// common/types/paginated.ts
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// common/types/api-response.ts
export interface ApiResponse<T> {
  error_code: number;
  data?: T;
  msg?: string;
}
```

## 4. 枚举与常量

- 业务状态优先使用 `enum`
- 简单固定集合使用 `as const` + 联合类型
- 枚举值使用字符串值而非默认数字值（利于调试）

```typescript
// ✅ 正确：字符串枚举
export enum UserStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  BANNED = 'banned',
}

// ✅ 正确：as const 联合
export const USER_ROLES = ['admin', 'editor', 'viewer'] as const;
export type UserRole = (typeof USER_ROLES)[number];
```

## 5. 类型导出

- 公共类型统一放在 `common/types/` 目录下
- 模块内的类型放在模块目录的 `types.ts` 或 `dto/` 中
- 禁止在多处分散定义相同结构，通过导入共享类型

## 6. 循环导入

出现循环导入时：

1. **优先**：检查模块/接口设计，重构领域边界消除循环
2. **次选**：提取公共类型到 `common/types/`
3. **不得已**：使用 `forwardRef(() => ModuleA)`（谨慎使用，并添加注释说明原因）

```typescript
// ❌ 不推荐：使用 forwardRef 掩耳盗铃
@Module({
  imports: [forwardRef(() => BModule)],
})
export class AModule {}

// ✅ 优先：重构领域边界
// 将双方共同依赖的类型或服务提取到独立的 SharedModule
```