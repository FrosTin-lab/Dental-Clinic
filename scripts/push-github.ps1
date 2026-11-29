# 把当前目录提交并推送到 GitHub（首次用 -Repo 指定仓库，之后可省略）。
#
# 用法：
#   .\scripts\push-github.ps1 -Repo https://github.com/你的账号/yaya-ft.git
#   .\scripts\push-github.ps1 -Message "更新体验版二维码"
#
# 说明：
#   · 首次会要求登录 GitHub（弹浏览器或输入 PAT），之后 Windows 会记住凭据
#   · .gitignore 已排除 node_modules / server/data / server/uploads / .env
param(
    [string]$Repo = '',
    [string]$Message = '',
    [string]$Branch = 'main'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path '.git')) {
    Write-Host '[1/5] 初始化仓库'
    git init -b $Branch | Out-Null
} else {
    Write-Host '[1/5] 仓库已存在'
}

if ($Repo) {
    $existing = git remote get-url origin 2>$null
    if ($existing) {
        if ($existing -ne $Repo) {
            Write-Host "      更新 remote: $existing -> $Repo"
            git remote set-url origin $Repo
        }
    } else {
        Write-Host "      添加 remote: $Repo"
        git remote add origin $Repo
    }
} elseif (-not (git remote get-url origin 2>$null)) {
    throw '首次推送需要 -Repo 参数，例如：-Repo https://github.com/you/yaya-ft.git'
}

Write-Host '[2/5] 检查敏感文件是否被排除'
$staged = git add -A --dry-run 2>$null
$bad = $staged | Select-String 'node_modules|server/data/|server/uploads/|\.env$'
if ($bad) {
    Write-Warning "以下文件本应被忽略，请检查 .gitignore："
    $bad | ForEach-Object { Write-Warning ('  ' + $_.Line) }
}

Write-Host '[3/5] 暂存改动'
git add -A

$dirty = -not [string]::IsNullOrWhiteSpace((git status --porcelain | Out-String))
if ($dirty) {
    if (-not $Message) { $Message = '更新：' + (Get-Date -Format 'yyyy-MM-dd HH:mm') }
    Write-Host "[4/5] 提交：$Message"
    git commit -q -m $Message
} else {
    Write-Host '[4/5] 没有改动需要提交'
}

Write-Host "[5/5] 推送到 origin/$Branch"
git push -u origin $Branch
if ($LASTEXITCODE -ne 0) { throw "推送失败（exit $LASTEXITCODE）。常见原因：仓库未创建、未登录、或远端已有内容。" }

Write-Host ''
Write-Host '完成。仓库地址：' -NoNewline
git remote get-url origin
