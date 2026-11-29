#!/usr/bin/env bash
# 服务器更新与查看（在项目根目录执行）
set -euo pipefail
cd "$(dirname "$0")/.."

echo "[1/4] 拉取代码（如使用 git）"
if [ -d .git ]; then git pull --ff-only; fi

echo "[2/4] 重新构建并启动"
docker compose up -d --build

echo "[3/4] 容器状态"
docker compose ps

echo "[4/4] 最近日志"
docker compose logs --tail=60 app
