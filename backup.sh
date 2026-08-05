#!/usr/bin/env bash
# ============================================================
# trade-crawlee — SQLite 在线备份
#
# 用 sqlite3 的 .backup 命令做一致性备份（WAL 模式下安全，无需停服）。
# 默认保留 14 天备份。
#
# 用法：
#   ./backup.sh                  # 备份到 ./backups/
#   ./backup.sh /custom/path     # 备份到指定目录
#   cron: 0 3 * * * /path/to/backup.sh >> /var/log/tc-backup.log 2>&1
# ============================================================

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
DB_PATH="${APIFY_DB_PATH:-$ROOT/apify-service/data/app.db}"
BACKUP_DIR="${1:-$ROOT/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "ERROR: sqlite3 CLI 未安装（macOS: brew install sqlite3）" >&2
  exit 1
fi

if [ ! -f "$DB_PATH" ]; then
  echo "WARN: 数据库不存在 $DB_PATH，跳过备份"
  exit 0
fi

mkdir -p "$BACKUP_DIR"
ts=$(date +%Y%m%d_%H%M%S)
dest="$BACKUP_DIR/app_${ts}.db"

# 在线一致性备份（WAL 模式下 .backup 自动合并 wal）
sqlite3 "$DB_PATH" ".backup '$dest'"

# 校验：备份可打开且非空
if sqlite3 "$dest" "PRAGMA integrity_check;" 2>/dev/null | grep -q "^ok$"; then
  size=$(du -h "$dest" | cut -f1)
  echo "[backup] OK $dest ($size)"
else
  echo "ERROR: 备份校验失败，删除损坏文件 $dest" >&2
  rm -f "$dest"
  exit 1
fi

# 清理过期备份
find "$BACKUP_DIR" -name "app_*.db" -mtime +"$RETENTION_DAYS" -delete 2>/dev/null || true
echo "[backup] 保留策略: $RETENTION_DAYS 天"
