# 03 Controller & Service 开发规范

## 1. Controller 约束
1. Controller **只做路由转发**，不实现业务逻辑，不直接操作数据库
2. 路由装饰器统一放在类上方，HTTP 方法路由简洁明确
3. 构造函数注入的服务应控制在合理范围内，过多注入说明职责过重
4. 统一使用全局 ValidationPipe，Controller 内不重复做参数校验
5. Controller 不写 try-catch，异常由全局异常过滤器统一处理

### 标准 Controller 示例

```typescript
@ApiTags('用户管理')
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  @ApiOperation({ summary: '创建用户' })
  @ApiCreatedResponse({ type: UserResponseDto })
  create(@Body() dto: CreateUserDto) {
    return this.userService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: '分页查询用户列表' })
  findAll(@Query() query: QueryUserDto) {
    return this.userService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: '查询用户详情' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.userService.findById(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: '部分更新用户' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto) {
    return this.userService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除用户' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.userService.remove(id);
  }
}
```

## 2. Service 约束
- 所有业务逻辑放置在 Service 中
- Service 只依赖数据层（DatabaseService）或其他 Service，不依赖 Controller
- 事务控制统一在 Service 层编排
- 方法统一 async/await，禁止裸 Promise、禁止混合 .then 风格
- 业务异常主动抛出（如 `NotFoundException`、`BadRequestException`），不吞掉错误

### 标准 Service 示例

```typescript
@Injectable()
export class UserService {
  constructor(
    private readonly db: DatabaseService,
  ) {}

  async create(dto: CreateUserDto): Promise<UserResponseDto> {
    const exists = await this.db.db.select().from(users)
      .where(eq(users.email, dto.email))
      .limit(1);
    if (exists.length) {
      throw new BadRequestException('邮箱已被注册');
    }
    const [user] = await this.db.db.insert(users).values({
      name: dto.name,
      email: dto.email,
    }).returning();
    return plainToInstance(UserResponseDto, user);
  }

  async findAll(query: QueryUserDto) {
    return this.db.db.select().from(users)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
  }
}
```

## 3. HTTP 语义遵守

| 方法 | 语义 | 典型用途 |
|------|------|---------|
| POST | 创建 | 创建资源，返回 201 |
| GET | 查询 | 列表/详情，无副作用 |
| PUT | 全量替换 | 整体更新资源 |
| PATCH | 部分更新 | 修改部分字段 |
| DELETE | 删除 | 删除资源 |

## 4. 分页约定
- 统一使用 Query DTO 接收 `page` / `pageSize` 参数，不使用路径参数
- 返回格式：`{ items: T[], total: number, page: number, pageSize: number }`

```typescript
export class PaginatedDto<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
```

## 5. 禁止行为
- Controller 内部写 try-catch
- Controller 直接 `new` 对象（实例化应由 DI 容器管理）
- Service 返回原始数据库实体不做脱敏
- Service 硬编码错误信息字符串（应使用定义好的错误码/异常类）
