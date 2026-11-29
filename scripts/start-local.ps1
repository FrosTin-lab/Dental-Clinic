# 本地启动（PowerShell）
# 用法：powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1
#       powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -Reset
param([switch]$Reset)

$root = Split-Path $PSScriptRoot -Parent
Set-Location (Join-Path $root 'server')

if (-not (Test-Path 'node_modules')) {
  Write-Host '[1/2] 首次启动，安装依赖...'
  npm install
}

if ($Reset) {
  Write-Host '[2/2] 重置演示数据...'
  node --no-warnings db/seed-cli.js --reset
}

Write-Host '启动服务：http://127.0.0.1:3000'
npm start
