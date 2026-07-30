# 08 开发交付自检清单
## 架构与模块
- [ ] 领域模块划分清晰，无循环依赖
- [ ] 文件命名遵守 kebab-case
- [ ] Controller 无业务逻辑

## DTO & 校验
- [ ] 入参DTO全部配置class-validator校验
- [ ] 区分请求DTO/响应DTO，无混用
- [ ] 敏感字段返回时脱敏剔除

## 代码 & TS
- [ ] 无大量 any
- [ ] `npx tsc --noEmit` 无报错
- [ ] Lint & Prettier 通过

## API文档
- [ ] 全部接口具备 ApiTags、ApiOperation
- [ ] DTO 属性带有 ApiProperty

## 安全强制检查
- [ ] 密码使用 Argon2id 加密
- [ ] Token 使用 HttpOnly Cookie
- [ ] 日志不输出敏感信息
- [ ] 无硬编码密钥、环境变量

## 异常处理
- [ ] 使用统一业务异常，不裸抛错误
- [ ] 外部调用具备异常捕获与转换

## ORM（Drizzle）
- [ ] 查询避免N+1问题
- [ ] 事务边界合理
- [ ] 索引设计到位

## 运行验证
- [ ] npm run start:dev 正常启动
- [ ] 接口可正常访问
- [ ] 单元测试（核心逻辑）执行通过