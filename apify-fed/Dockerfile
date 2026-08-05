# ============================================================
# apify-fed — 生产镜像（构建 + nginx 静态托管）
# ============================================================

# ── 阶段 1：构建 ──
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ── 阶段 2：nginx 托管 ──
FROM nginx:1.27-alpine AS runtime

# 前端构建产物（Vite 默认 dist/）
COPY --from=builder /app/dist /usr/share/nginx/html

# nginx 配置：SPA 回退 + /api 反代到后端服务
RUN printf '%s\n' \
  'server {' \
  '  listen 80;' \
  '  server_name _;' \
  '  root /usr/share/nginx/html;' \
  '  index index.html;' \
  '  location / {' \
  '    try_files $uri $uri/ /index.html;' \
  '  }' \
  '  location /api/ {' \
  '    proxy_pass http://apify-service:3002;' \
  '    proxy_set_header Host $host;' \
  '    proxy_set_header X-Real-IP $remote_addr;' \
  '    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;' \
  '    proxy_read_timeout 300s;' \
  '    proxy_buffering off;' \
  '  }' \
  '}' \
  > /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
