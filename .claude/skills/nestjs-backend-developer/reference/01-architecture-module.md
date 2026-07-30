# 01 架构与模块规范
## 1. 总体架构原则
1. 采用**领域模块化**，禁止按层分包（不单独建立 controller/service/dto 顶层文件夹）
2. 一个领域 = 一个 Module，高内聚、低耦合
3. 模块依赖单向，禁止循环依赖；出现循环依赖优先重构领域边界
4. 公共能力放入 `common/`，业务逻辑禁止放入 common
5. 数据库层统一收敛至 `database/`，不分散在业务模块内

## 2. 标准目录结构

src
├── main.ts
├── app.module.ts
├── config/ # 配置模块、环境变量校验
├── common/ # 全局通用：装饰器、过滤器、守卫、拦截器、工具、类型
├── modules/ # 业务领域模块
│ └── user/
│ ├── dto/
│ ├── user.controller.ts
│ ├── user.service.ts
│ └── user.module.ts
├── database/ # Drizzle 入口、schema、迁移
└── scripts/


## 3. Module 编写规则
1. Module 只负责声明：controller、provider、exports
2. 仅对外暴露必须被外部调用的 Service，最小导出原则
3. 禁止在 Module 内部编写业务逻辑
4. 共享模块统一在根 AppModule 导入，或按需在业务模块导入

## 4. 分层职责边界
- Controller：接收HTTP请求、参数转发、调用Service、返回响应
- Service：承载业务逻辑、事务编排、调用数据层
- DatabaseService：封装Drizzle操作，原始查询、CRUD

## 5. 模块通信规范
1. 同项目内部：直接注入 Service
2. 跨服务：使用封装后的 HTTP Client（参考14-cross-service-http）
3. 异步场景优先事件模式，禁止轮询实现消息通知

## 6. 禁止行为
- 在 Controller 中写数据库查询、复杂业务逻辑
- 将业务DTO、业务实体放入 common
- 模块之间互相导入产生循环依赖
- 新建顶层 controller/service 目录