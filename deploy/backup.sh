#!/usr/bin/env bash
# 在服务器项目根目录执行：bash deploy/backup.sh
set -euo pipefail
cd "$(dirname "$0")/.."

STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p server/data/backups

docker compose exec -T app node --no-warnings scripts/backup.js "$STAMP"
tar czf "server/data/backups/uploads-${STAMP}.tar.gz" -C server uploads
find server/data/backups -type f -mtime +14 -delete

echo "[backup] 完成：server/data/backups/app-${STAMP}.db 与 uploads-${STAMP}.tar.gz"
