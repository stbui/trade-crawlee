# 02 文件命名规范
## 1. 文件命名
全部使用 **kebab-case**

user.controller.ts
user.service.ts
create-user.dto.ts
transform.interceptor.ts
jwt-auth.guard.ts

## 2. 类命名（PascalCase）
- Controller：`UserController`
- Service：`UserService`
- DTO：`CreateUserDto`
- Guard：`JwtAuthGuard`
- Interceptor：`TransformInterceptor`
- Filter：`HttpExceptionFilter`

## 3. 变量、函数、方法
- 普通变量/函数：camelCase
- 常量：UPPER_SNAKE_CASE
- 私有成员：允许前缀 `#` 或 `private`，不推荐下划线前缀

## 4. 装饰器、路由、API路径
- API路径全部小写，使用横杠 `/user-profile`
- 禁止驼峰路径 `/userProfile`

## 5. 导入排序规则
1. 外部依赖（@nestjs、class-validator、argon2等）
2. 内部通用 common
3. database、config
4. 当前模块内部文件
每组之间空一行

## 6. 禁止写法
- PascalCase 文件：`UserController.ts` ❌
- snake_case 文件：`user_controller.ts` ❌
- 文件名混用大小写