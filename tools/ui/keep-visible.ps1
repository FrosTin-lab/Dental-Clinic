Add-Type -Namespace Win -Name Api -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
'@
while ($true) {
  $p = Get-Process wechatdevtools -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) {
    $h = $p.MainWindowHandle
    if ([Win.Api]::IsIconic($h)) { [Win.Api]::ShowWindow($h, 4) | Out-Null }
    [Win.Api]::SetWindowPos($h, [IntPtr](-1), 40, 40, 1200, 760, 0x0010) | Out-Null
  }
  Start-Sleep -Milliseconds 700
}
