# 06 API 文档规范（Swagger / OpenAPI）

## 1. 基础依赖

`@nestjs/swagger`（NestJS 内置集成，无需额外安装）

## 2. 全局约定

1. Controller 必须添加 `@ApiTags('分组名称')`
2. 每个接口方法添加 `@ApiOperation({ summary: '简短描述' })`
3. 所有 DTO 属性添加 `@ApiProperty()` 或 `@ApiPropertyOptional()`
4. 统一标注响应状态码：`@ApiOkResponse()` / `@ApiCreatedResponse()` / `@ApiResponse()`

## 3. 代码示例

```typescript
@ApiTags('用户管理')
@Controller('users')
export class UserController {
  @Post()
  @ApiOperation({ summary: '创建用户' })
  @ApiCreatedResponse({ type: UserResponseDto, description: '创建成功' })
  @ApiBadRequestResponse({ description: '参数校验失败' })
  create(@Body() dto: CreateUserDto) {
    return this.userService.create(dto);
  }
}
```

DTO 属性注解：

```typescript
export class CreateUserDto {
  @ApiProperty({ description: '用户名', example: '张三', minLength: 2, maxLength: 50 })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  name: string;

  @ApiPropertyOptional({ description: '年龄', example: 25 })
  @IsOptional()
  @IsInt()
  @Min(0)
  age?: number;
}
```

## 4. 通用状态码语义

| 状态码 | 含义 | 典型场景 |
|--------|------|---------|
| 200 | 成功 | GET 查询、PUT/PATCH 更新 |
| 201 | 创建成功 | POST 创建资源 |
| 204 | 删除成功 | DELETE 无返回体 |
| 400 | 参数校验失败 | DTO 校验不通过 |
| 401 | 未登录 / Token 失效 | JWT 过期或未携带 |
| 403 | 权限不足 | 角色无权访问 |
| 404 | 资源不存在 | ID 不存在 |
| 409 | 资源冲突 | 唯一约束重复 |
| 500 | 服务器内部异常 | 未预料的系统错误 |

## 5. API 版本策略

如需版本管理：使用**路径版本** `/v1/users`，不采用 Header 版本。
建议在 Controller 路径中体现：`@Controller('v1/users')`。

## 6. 示例规范

- 复杂 DTO 的 `@ApiProperty` 应添加 `example` 字段，让 Swagger UI 展示示例值
- 枚举字段使用 `@ApiProperty({ enum: StatusEnum })` 或 `@ApiProperty({ enum: ['active', 'inactive'] })`

## 7. 禁止行为

- 存在接口无任何 Swagger 注解
- 直接返回数据库实体用于文档生成（应通过 Response DTO）
- `summary` 写过长文本（保持 10-20 字内）
- 使用 `@ApiHideProperty()` 隐藏字段但不处理业务逻辑