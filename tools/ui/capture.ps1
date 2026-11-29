param(
  [string]$Out = '..\..\docs\ui\before',
  [string]$Only = ''
)
$ErrorActionPreference = 'Stop'
$CLI = 'D:\wechatcode\微信web开发者工具\cli.bat'
$ROOT = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$PORT = 9421

Add-Type -Namespace Win -Name Api -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
'@

function Get-DevToolsWindow {
  $p = Get-Process wechatdevtools -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) { return $p.MainWindowHandle }
  return [IntPtr]::Zero
}

function Test-Port {
  return [bool](Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq $PORT })
}

# 1. 确保开发者工具以自动化方式启动
if (-not (Test-Port)) {
  Write-Host 'starting wechat devtools with automation...'
  & $CLI quit 2>$null | Out-Null
  Start-Sleep -Seconds 3
  Start-Process -FilePath $CLI -ArgumentList @('auto', '--project', $ROOT, '--auto-port', "$PORT")
  $waited = 0
  while (-not (Test-Port) -and $waited -lt 90) {
    Start-Sleep -Seconds 2
    $waited += 2
  }
  if (-not (Test-Port)) { throw 'devtools automation port not ready' }
  Start-Sleep -Seconds 4
}

# 2. 让窗口可见（截图需要渲染，最小化或完全被遮挡时截图会挂起）；不抢占用户焦点
$h = Get-DevToolsWindow
if ($h -ne [IntPtr]::Zero) {
  [Win.Api]::ShowWindow($h, 4) | Out-Null
  [Win.Api]::SetWindowPos($h, [IntPtr](-1), 40, 40, 1200, 760, 0x0010) | Out-Null
  Start-Sleep -Milliseconds 900
}

$args = @('shoot.js', '--out', $Out)
if ($Only) { $args += @('--only', $Only) }
Push-Location $PSScriptRoot
try {
  & node @args
  $code = $LASTEXITCODE
} finally {
  # 3. 结束后取消置顶并最小化，尽量不打扰桌面
  $h = Get-DevToolsWindow
  if ($h -ne [IntPtr]::Zero) {
    [Win.Api]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0013) | Out-Null
    [Win.Api]::ShowWindow($h, 6) | Out-Null
  }
  Pop-Location
}
exit $code
