#!/usr/bin/env bash
# 演示前自检：今天哪家店有班、今日队列多少、该用哪个账号演示。
# 用法（服务器项目根目录）：bash deploy/check-demo.sh
set -uo pipefail
cd "$(dirname "$0")/.."

DOMAIN="$(grep -E '^DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '[:space:]')"
if [ -z "$DOMAIN" ] || [ "$DOMAIN" = "api.example.com" ]; then
  BASE="http://127.0.0.1:3000"
else
  BASE="https://$DOMAIN"
fi

login() {
  curl -s --max-time 8 -X POST -H 'Content-Type: application/json' \
    -d "{\"account\":\"$1\",\"password\":\"123456\"}" "$BASE/api/auth/login" \
    | python3 -c 'import sys,json
try:
    print(json.load(sys.stdin).get("data",{}).get("token",""))
except Exception:
    print("")' 2>/dev/null
}

get() { curl -s --max-time 8 -H "Authorization: Bearer $1" "$BASE$2"; }

QUEUE_PY='import sys,json
d=json.load(sys.stdin).get("data",{})
c=d.get("counts",{})
print("  日期", d.get("date"), "| 候诊", c.get("waiting",0), "| 已签到", c.get("checkedIn",0),
      "| 就诊中", c.get("inProgress",0), "| 列表", len(d.get("list",[])), "条")'

DOC_PY='import sys,json
d=json.load(sys.stdin).get("data",{})
c=d.get("counts",{})
print("  今日预约", c.get("todayAppointments",0), "| 候诊", c.get("waiting",0),
      "| 就诊中", c.get("inProgress",0), "| 已完成", c.get("completed",0),
      "| 待审申请", c.get("pendingRequests",0))'

echo "======================================================"
echo " 演示前自检  $(date '+%Y-%m-%d %H:%M')  周$(date +%u | sed 's/1/一/;s/2/二/;s/3/三/;s/4/四/;s/5/五/;s/6/六/;s/7/日/')"
echo " 接口: $BASE"
echo "======================================================"

echo ""
echo "【前台 · 今日队列】"
for acc in front01 front02; do
  T="$(login "$acc")"
  if [ -z "$T" ]; then echo "  $acc 登录失败"; continue; fi
  printf '  %s\n' "$acc"
  get "$T" "/api/appointments/queue/today" | python3 -c "$QUEUE_PY" 2>/dev/null || echo "  读取失败"
done

echo ""
echo "【牙医 · 今日】"
for acc in doctor01 doctor02 doctor03 doctor04; do
  T="$(login "$acc")"
  if [ -z "$T" ]; then echo "  $acc 登录失败"; continue; fi
  NAME="$(get "$T" "/api/home/summary" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("data",{}).get("user",{}).get("name",""))' 2>/dev/null)"
  printf '  %-9s %s\n' "$acc" "$NAME"
  get "$T" "/api/home/summary" | python3 -c "$DOC_PY" 2>/dev/null || echo "  读取失败"
done

echo ""
echo "提示："
echo "  · 队列/今日预约全为 0 → 这家店今天没排班（周日麓南店休息），换另一家店账号演示。"
echo "  · 数据太旧 → 先重置：docker compose exec app node --no-warnings db/seed-cli.js --reset"
echo "  · 重置会重建账号，手机上需要重新登录（密码仍为 123456）。"
