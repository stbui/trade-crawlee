#!/usr/bin/env bash
# trade-crawlee 一键启动脚本
# 同时启动后端 (apify-service) 和前端 (apify-fed)
#
# 用法：
#   ./start.sh           前台运行（Ctrl+C 停止全部）
#   ./start.sh --daemon  后台运行（nohup 脱离，日志在 /tmp/tc-backend.log、/tmp/tc-frontend.log）
#   ./start.sh --stop    停止 daemon 模式的服务

set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$ROOT/.dev.pids"
MODE="${1:-foreground}"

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

if [ "$MODE" = "--stop" ]; then
  cleanup
fi

# daemon 模式：不注册 trap（脚本退出即返回，服务由 nohup 守护）
if [ "$MODE" != "--daemon" ]; then
  trap cleanup SIGINT SIGTERM EXIT
fi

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
if [ "$MODE" = "--daemon" ]; then
  nohup npm run start:dev > /tmp/tc-backend.log 2>&1 < /dev/null &
else
  npm run start:dev &
fi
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
if [ "$MODE" = "--daemon" ]; then
  nohup npm run dev > /tmp/tc-frontend.log 2>&1 < /dev/null &
else
  npm run dev &
fi
FRONTEND_PID=$!
echo "$FRONTEND_PID" >> "$PID_FILE"

echo ""
echo "══════════════════════════════════"
echo "  后端: http://localhost:3002"
echo "  前端: http://localhost:5173"
echo "  daemon 模式日志: /tmp/tc-backend.log /tmp/tc-frontend.log"
echo "══════════════════════════════════"
echo ""

# daemon 模式：写 pid 后立即返回（服务由 nohup 守护）
if [ "$MODE" = "--daemon" ]; then
  echo "✅ daemon 模式已启动 (PID 记录于 .dev.pids)"
  exit 0
fi

# 前台模式：等待任意子进程退出
wait
