#!/usr/bin/env bash
# 部署后体检。在服务器项目根目录执行：bash deploy/check.sh
# 只读检查，不改任何东西。兼容两种模式：
#   - 备案前：docker-compose.dev.yml，服务暴露在 :3000
#   - 备案后：docker compose（app + caddy），对外 https://域名
set -uo pipefail

cd "$(dirname "$0")/.."

ok()   { printf '  [ OK ] %s\n' "$*"; }
bad()  { printf '  [FAIL] %s\n' "$*"; }
info() { printf '  [ .. ] %s\n' "$*"; }

FAILS=0
fail() { bad "$*"; FAILS=$((FAILS + 1)); }

echo "== 1. 运行时 =="
if command -v docker >/dev/null 2>&1; then
  ok "docker $(docker --version 2>/dev/null | sed 's/Docker version //;s/,.*//')"
else
  fail "docker 未安装，先执行 bash deploy/setup-server.sh"
fi
if docker compose version >/dev/null 2>&1; then
  ok "docker compose 可用"
else
  fail "docker compose 插件不可用"
fi

echo "== 2. 容器 =="
APP_ID="$(docker ps -q --filter 'label=com.docker.compose.service=app' 2>/dev/null | head -n1)"
CADDY_ID="$(docker ps -q --filter 'label=com.docker.compose.service=caddy' 2>/dev/null | head -n1)"
docker ps --filter 'label=com.docker.compose.project' --format '  {{.Names}}  {{.Status}}' 2>/dev/null || true
if [ -n "$APP_ID" ]; then ok "app 容器在运行"; else fail "app 容器没在运行（看第 6 节日志）"; fi
if [ -n "$CADDY_ID" ]; then ok "caddy 容器在运行"; else info "caddy 未运行（备案前只有 app 属正常）"; fi

echo "== 3. 健康检查 =="
MODE="unknown"
if curl -fsS --max-time 5 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
  ok "本机 :3000 /api/health 通过"
  MODE="dev"
fi
DOMAIN_VAL="$(grep -E '^DOMAIN=' .env 2>/dev/null | cut -d= -f2- | tr -d '[:space:]')"
if [ -n "$DOMAIN_VAL" ] && [ "$DOMAIN_VAL" != "api.example.com" ]; then
  if curl -fsS --max-time 8 "https://${DOMAIN_VAL}/api/health" >/dev/null 2>&1; then
    ok "https://${DOMAIN_VAL}/api/health 通过"
    MODE="prod"
  else
    fail "https://${DOMAIN_VAL}/api/health 不通（证书 / DNS / 备案 / 80&443 放行 / caddy 日志）"
    MODE="prod-broken"
  fi
else
  info "DOMAIN 未配置（备案前正常）：确认 http://公网IP:3000/api/health 能从手机打开"
fi
if [ "$MODE" = "unknown" ]; then
  fail "本机 3000 不通，且没配置域名：后端没起来"
fi
case "$MODE" in
  dev)
    IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
    [ -n "$IP" ] && echo "         公网 IP: ${IP}  → 手机试 http://${IP}:3000/api/health"
    ;;
esac

echo "== 4. 网络与防火墙 =="
(ss -ltnp 2>/dev/null || netstat -ltnp 2>/dev/null) | grep -E ':(80|443|3000)\b' || info "80/443/3000 未见监听（按当前模式判断）"
if command -v ufw >/dev/null 2>&1; then
  ufw status 2>/dev/null | head -n 10 || true
fi
info "阿里云安全组需另外在控制台放行，两处都开才通"

echo "== 5. 资源 =="
df -h / | tail -n 1
free -h 2>/dev/null | head -n 2 || true
info "2C2G + 2G swap 属正常"

echo "== 6. 最近日志（app 20 行）=="
if [ -n "$APP_ID" ]; then
  docker logs --tail 20 "$APP_ID" 2>&1 || true
else
  info "没有 app 容器，跳过"
fi

echo
if [ "$FAILS" -eq 0 ]; then
  echo "体检通过。"
else
  echo "有 ${FAILS} 项未通过，按上面提示处理。"
fi
exit "$FAILS"
