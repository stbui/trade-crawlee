# 10 代码格式与工具链规范
## 1. 工具
ESLint + Prettier

## 2. 脚本命令（package.json）
```json
{
  "lint": "eslint src/**/*.ts",
  "lint:fix": "eslint src/**/*.ts --fix",
  "format": "prettier --write src/**/*.ts"
}
```

## 3. Prettier 基础规则

- 单引号
- 行宽 120
- 尾随逗号 all
4. Import 排序
外部包 → common → database → 当前模块
5. 提交前强制校验
推荐配置 husky + lint-staged
6. 禁止行为
提交未格式化代码
随意禁用 eslint 规则