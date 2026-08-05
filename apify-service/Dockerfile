# ============================================================
# apify-service — 生产镜像（两阶段构建）
# ============================================================

# ── 阶段 1：构建 ──
FROM node:22-alpine AS builder
WORKDIR /app

# 依赖层（利用 Docker 缓存）
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 源码 + 构建
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ── 阶段 2：运行 ──
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

# 运行时依赖（不含 devDependencies）
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --from=builder /app/dist ./dist

# 数据目录（SQLite + 快照 + actor 工作区）
RUN mkdir -p /app/data

# 健康检查：存活 + 就绪
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3002/health/ready || exit 1

EXPOSE 3002
CMD ["node", "dist/main.js"]
