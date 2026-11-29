#!/usr/bin/env bash
# 备案通过后：从「IP:80 演示模式」一条命令切到「HTTPS 正式模式」。
#
# 用法（在服务器项目根目录）：
#   1) 先把 .env 里的 DOMAIN 改成真实域名：DOMAIN=api.yaya-ft.cn
#   2) 阿里云 DNS 加 A 记录：api -> 本机公网 IP
#   3) bash deploy/switch-https.sh
#
# 脚本会：校验域名/DNS → 停掉 IP 演示容器释放 80 → 启动 app + caddy →
#         等 Caddy 自动申请证书 → 验收 https://域名/api/health
set -euo pipefail

cd "$(dirname "$0")/.."

[ -f .env ] || { echo ".env 不存在，先 cp .env.example .env" >&2; exit 1; }

DOMAIN="$(grep -E '^DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '[:space:]')"
if [ -z "$DOMAIN" ] || [ "$DOMAIN" = "api.example.com" ]; then
  echo "请先改 .env：DOMAIN=api.你的域名（不要带 https:// 和末尾斜杠）" >&2
  exit 1
fi
case "$DOMAIN" in
  *://*|*/*) echo "DOMAIN 只填主机名，例如 api.yaya-ft.cn，不要带协议或路径" >&2; exit 1 ;;
esac

echo "[1/6] 目标域名: $DOMAIN"
IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
echo "      本机公网 IP: ${IP:-unknown}"

echo "[2/6] 检查 DNS 解析"
RESOLVED="$(getent hosts "$DOMAIN" 2>/dev/null | awk '{print $1}' | head -n1 || true)"
if [ -z "$RESOLVED" ]; then
  echo "  DNS 未解析：去阿里云 DNS 控制台加一条 A 记录 $DOMAIN -> ${IP:-服务器公网IP}，等 1~10 分钟再跑本脚本" >&2
  exit 1
fi
if [ -n "$IP" ] && [ "$RESOLVED" != "$IP" ]; then
  echo "  DNS 解析到 $RESOLVED，与服务器 $IP 不一致。如果用了 CDN/代理请手动确认，否则先改 A 记录。" >&2
  exit 1
fi
echo "      -> $RESOLVED"

echo "[3/6] 停掉 IP 演示容器，释放 80/3000"
docker compose -f docker-compose.dev.yml -f docker-compose.port80.yml down 2>/dev/null || true
docker compose -f docker-compose.dev.yml down 2>/dev/null || true

echo "[4/6] 启动正式编排（app + caddy）"
docker compose up -d --build
docker compose ps

echo "[5/6] 等 Caddy 申请证书（最多 120 秒）"
OK=0
for _ in $(seq 1 24); do
  if curl -fsS --max-time 5 "https://$DOMAIN/api/health" >/dev/null 2>&1; then
    OK=1
    break
  fi
  sleep 5
done

if [ "$OK" != "1" ]; then
  echo ""
  echo "HTTPS 还没成功。caddy 最近日志：" >&2
  docker compose logs --tail=40 caddy >&2 || true
  echo "" >&2
  echo "常见原因（按概率排）：" >&2
  echo "  1. 域名还没完成 ICP 备案 → 阿里云拦截 80 端口，HTTP-01 校验必失败" >&2
  echo "  2. DNS 还没生效（刚加记录）" >&2
  echo "  3. 安全组没放行 80/443" >&2
  echo "  4. 80 被别的进程占用：ss -ltnp | grep ':80 '" >&2
  exit 1
fi

echo "[6/6] 验收"
curl -s "https://$DOMAIN/api/health"; echo
echo ""
echo "HTTPS 上线完成。接着做："
echo "  1) ufw delete allow 3000/tcp        # 3000 不再需要"
echo "  2) 阿里云安全组删除 3000 规则（如已加）"
echo "  3) 小程序 miniprogram/config/index.js 的 PROD_BASE_URL 改成 https://$DOMAIN"
echo "  4) 微信后台 → 开发管理 → 服务器域名：request / uploadFile 都填 https://$DOMAIN"
echo "  5) 上传新版本并设为体验版"
