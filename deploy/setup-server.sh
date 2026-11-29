#!/usr/bin/env bash
# 阿里云 ECS（Ubuntu 22.04）初始化脚本，可重复执行。
# 用法：
#   bash deploy/setup-server.sh
#   ALLOW_3000=1 bash deploy/setup-server.sh        # 备案前用 IP:3000 演示时放行 3000（默认就是 1）
#   DOCKER_MIRROR=https://xxxx.mirror.aliyuncs.com bash deploy/setup-server.sh   # 配加速器
#
# 说明：本脚本只处理“服务器内部”。阿里云控制台的“安全组”需要你另外放行端口，
#       两处都放行才算通（安全组拦截时 ufw 放行也没用）。
set -euo pipefail

cd "$(dirname "$0")/.."

SUDO=""
if [ "$(id -u)" -ne 0 ]; then SUDO="sudo"; fi

ALLOW_3000="${ALLOW_3000:-1}"
DOCKER_MIRROR="${DOCKER_MIRROR:-}"

echo "[0/7] 环境检查"
if [ ! -r /etc/os-release ]; then
  echo "无法识别系统，本脚本仅支持 Ubuntu 22.04 / Debian。" >&2
  exit 1
fi
. /etc/os-release
CODENAME="${VERSION_CODENAME:-jammy}"
echo "  系统: ${PRETTY_NAME:-unknown}  (codename=${CODENAME})"
case "${ID:-}" in
  ubuntu|debian) ;;
  *)
    echo "  当前系统不是 Ubuntu/Debian，本脚本的安装步骤不适用。" >&2
    echo "  请在阿里云控制台把实例重置为 Ubuntu 22.04，或手工安装 Docker。" >&2
    exit 1
    ;;
esac

echo "[1/7] 系统更新与基础工具"
$SUDO apt-get update -y
$SUDO apt-get install -y ca-certificates curl git ufw tar gnupg

echo "[2/7] 时区与 2G swap"
$SUDO timedatectl set-timezone Asia/Shanghai || true
if ! swapon --show | grep -q swapfile; then
  $SUDO fallocate -l 2G /swapfile || $SUDO dd if=/dev/zero of=/swapfile bs=1M count=2048
  $SUDO chmod 600 /swapfile
  $SUDO mkswap /swapfile
  $SUDO swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
fi

if [ "$ALLOW_3000" = "1" ]; then
  echo "[3/7] 本机防火墙 ufw（22 / 80 / 443 / 3000）"
else
  echo "[3/7] 本机防火墙 ufw（22 / 80 / 443）"
fi
$SUDO ufw allow 22/tcp
$SUDO ufw allow 80/tcp
$SUDO ufw allow 443/tcp
if [ "$ALLOW_3000" = "1" ]; then
  $SUDO ufw allow 3000/tcp
fi
$SUDO ufw --force enable

echo "[4/7] 安装 Docker（阿里云 docker-ce 镜像源）"
if ! command -v docker >/dev/null 2>&1; then
  $SUDO install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://mirrors.aliyun.com/docker-ce/linux/ubuntu/gpg \
    | $SUDO gpg --dearmor -o /etc/apt/keyrings/docker.gpg --yes
  $SUDO chmod a+r /etc/apt/keyrings/docker.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://mirrors.aliyun.com/docker-ce/linux/ubuntu ${CODENAME} stable" \
    | $SUDO tee /etc/apt/sources.list.d/docker.list >/dev/null
  $SUDO apt-get update -y
  $SUDO apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
$SUDO systemctl enable --now docker
$SUDO usermod -aG docker "$USER" 2>/dev/null || true

echo "[5/7] 安装 compose 插件"
if ! docker compose version >/dev/null 2>&1; then
  $SUDO apt-get install -y docker-compose-plugin || true
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "  docker compose 仍不可用，请手工执行：apt-get install -y docker-compose-plugin" >&2
  exit 1
fi

echo "[6/7] Docker Hub 镜像加速"
if [ -n "$DOCKER_MIRROR" ]; then
  $SUDO mkdir -p /etc/docker
  printf '{\n  "registry-mirrors": ["%s"]\n}\n' "$DOCKER_MIRROR" | $SUDO tee /etc/docker/daemon.json >/dev/null
  $SUDO systemctl restart docker
  echo "  已写入 /etc/docker/daemon.json: $DOCKER_MIRROR"
else
  echo "  未设置 DOCKER_MIRROR，跳过。"
  echo "  如果后面 docker compose build 拉 node:24-slim / caddy:2-alpine 超时，"
  echo "  去阿里云控制台 → 容器镜像服务 → 镜像工具 → 镜像加速器，复制专属地址，然后："
  echo "    DOCKER_MIRROR=https://xxxx.mirror.aliyuncs.com bash deploy/setup-server.sh"
fi

echo "[7/7] 完成"
echo ""
echo "下一步（重要）："
echo "  1) 阿里云控制台 → 安全组 → 入方向放行 22 / 80 / 443（备案前再放行 3000）"
echo "  2) 断开 SSH 重新登录，让 docker 用户组生效（docker version 不报权限错误）"
echo "  3) cp .env.example .env && nano .env   # 填 JWT_SECRET（openssl rand -hex 32）"
echo "  4) 备案前：docker compose -f docker-compose.dev.yml up -d --build"
echo "     备案后：DOMAIN=api.你的域名 配好后 docker compose up -d --build"
echo "  5) curl http://127.0.0.1:3000/api/health"
