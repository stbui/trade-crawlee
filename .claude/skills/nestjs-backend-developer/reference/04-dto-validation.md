# 04 DTO 与数据验证规范
## 1. DTO分类
1. Request DTO：接收前端入参（CreateUserDto / UpdateUserDto）
2. Response DTO：返回给前端的模型 UserResponseDto
> 禁止使用同一个DTO同时承担入参和出参

## 2. 校验依赖
统一使用 `class-validator` + `class-transformer`
全局启用 `transform: true`

## 3. 通用校验规则
- 必填字段：`@IsNotEmpty()`
- 字符串：`@IsString()`
- 邮箱：`@IsEmail()`
- 数字：`@IsInt()` / `@IsNumber()`
- 布尔：`@IsBoolean()`

## 4. 继承与组合规范
更新 DTO 使用 `PartialType` / `PickType` / `OmitType` / `IntersectionType`
```typescript
import { PartialType, PickType, OmitType, IntersectionType } from '@nestjs/swagger';

// 更新：继承创建DTO全部字段，设为可选
export class UpdateUserDto extends PartialType(CreateUserDto) {}

// 选择：仅暴露特定字段
export class UserProfileResponseDto extends PickType(CreateUserDto, ['name', 'avatar'] as const) {}

// 排除：移除敏感字段
export class SafeUserDto extends OmitType(CreateUserDto, ['password'] as const) {}

// 组合：合并多个 DTO
export class CreateUserWithProfileDto extends IntersectionType(CreateUserDto, CreateProfileDto) {}
```

## 5. 响应 DTO 要求
- 敏感字段（password、token）必须剔除或使用 OmitType
- 使用 `@ApiProperty()` 完善文档
- 日期统一输出 ISO 字符串
- 列表响应包裹分页信息：`{ items: T[], total: number, page: number, pageSize: number }`

```typescript
export class UserResponseDto {
  @ApiProperty({ description: '用户ID', example: 1 })
  id: number;

  @ApiProperty({ description: '用户名', example: '张三' })
  name: string;

  @ApiProperty({ description: '创建时间', example: '2026-07-26T08:00:00Z' })
  createdAt: string;

  // password 字段不在其中，自然排除
}
```

## 6. 禁止行为
- DTO 内写业务逻辑
- 直接返回数据库原始实体给前端
- 关闭全局校验管道自行校验
- 在 DTO 使用 any
- 不添加 ApiProperty 注解
- 同一个 DTO 同时作为入参和出参
