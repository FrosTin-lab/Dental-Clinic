#!/usr/bin/env bash
# 实时查看接口调用：谁调了什么、返回码多少。
# 用法（服务器项目根目录）：
#   bash deploy/tail-requests.sh        # 最近 50 条
#   bash deploy/tail-requests.sh -f     # 持续跟随，Ctrl+C 退出
set -uo pipefail
cd "$(dirname "$0")/.."

ARGS=(logs --tail=50 caddy)
if [ "${1:-}" = "-f" ]; then
  ARGS=(logs -f --tail=10 caddy)
fi

docker compose "${ARGS[@]}" 2>/dev/null \
  | sed -E 's/\x1b\[[0-9;]*m//g' \
  | grep 'http.log.access' \
  | sed -E 's/.*"method": "([^"]*)", "host": "([^"]*)", "uri": "([^"]*)".*"status": ([0-9]+).*/\1 \2\3  ->  \4/'
