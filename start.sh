#!/usr/bin/env bash
# trade-crawlee 一键启动脚本
# 同时启动后端 (apify-service) 和前端 (apify-fed)

set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$ROOT/.dev.pids"

cleanup() {
  echo ""
  echo "🛑 正在停止服务..."
  if [ -f "$PID_FILE" ]; then
    while read -r pid; do
      kill "$pid" 2>/dev/null || true
    done < "$PID_FILE"
    rm -f "$PID_FILE"
  fi
  echo "✅ 已停止所有服务"
  exit 0
}

trap cleanup SIGINT SIGTERM EXIT

# 清理旧进程
if [ -f "$PID_FILE" ]; then
  echo "🧹 清理残留进程..."
  while read -r pid; do
    kill "$pid" 2>/dev/null || true
  done < "$PID_FILE"
  rm -f "$PID_FILE"
fi
# 确保端口未被占用
for port in 3002 5173; do
  pid=$(lsof -ti :"$port" 2>/dev/null) && kill -9 "$pid" 2>/dev/null && echo "  释放端口 $port" || true
done

# 启动后端
echo "🚀 启动后端 (apify-service)..."
cd "$ROOT/apify-service"
npm run start:dev &
BACKEND_PID=$!
echo "$BACKEND_PID" > "$PID_FILE"

# 等待后端就绪
echo "⏳ 等待后端启动..."
for i in $(seq 1 30); do
  if curl -s http://localhost:3002/api/auth/me > /dev/null 2>&1; then
    echo "✅ 后端已就绪 (localhost:3002)"
    break
  fi
  if [ $i -eq 30 ]; then
    echo "⚠️ 后端启动超时，请检查日志"
  fi
  sleep 1
done

# 启动前端
echo "🚀 启动前端 (apify-fed)..."
cd "$ROOT/apify-fed"
npm run dev &
FRONTEND_PID=$!
echo "$FRONTEND_PID" >> "$PID_FILE"

echo ""
echo "══════════════════════════════════"
echo "  后端: http://localhost:3002"
echo "  前端: http://localhost:5173"
echo "  按 Ctrl+C 停止所有服务"
echo "══════════════════════════════════"
echo ""

# 等待任意子进程退出
wait
