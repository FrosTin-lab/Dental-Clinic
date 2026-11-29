# Pack the server payload and upload it to the Aliyun ECS host over SSH/SCP.
#
# Why a staging copy: Windows' bundled tar.exe (bsdtar) cannot handle non-ASCII
# path names, and this project lives under "...\Desktop\小程序制作". Copying the
# payload to an ASCII-only temp folder first keeps tar from failing with
# "Couldn't visit directory".
#
# Usage (run from anywhere; Windows PowerShell 5.1 or pwsh):
#   .\scripts\pack-upload.ps1 -Server 101.132.65.167
#   .\scripts\pack-upload.ps1 -Server 101.132.65.167 -RemoteDir /opt/dental -KeepLocal
#
# Auth: uses ~\.ssh\dental_deploy if present, otherwise asks for the password.
param(
    [Parameter(Mandatory = $true)][string]$Server,
    [string]$User = 'root',
    [string]$RemoteDir = '/opt/dental',
    [string]$IdentityFile = '',
    [switch]$KeepLocal
)

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$target = "$User@$Server"
$archive = Join-Path $env:TEMP 'dental.tar.gz'
$stage = Join-Path $env:TEMP 'dental-pack'

function Resolve-Tool([string]$toolName) {
    $cmd = Get-Command $toolName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        (Join-Path $env:WINDIR "System32\OpenSSH\$toolName.exe"),
        (Join-Path $env:ProgramFiles "OpenSSH\$toolName.exe"),
        (Join-Path $env:WINDIR "System32\$toolName.exe")
    )
    foreach ($c in $candidates) { if (Test-Path $c) { return $c } }
    return $null
}

$tarCmd = Resolve-Tool 'tar'
$sshCmd = Resolve-Tool 'ssh'
$scpCmd = Resolve-Tool 'scp'
$missing = @()
if (-not $tarCmd) { $missing += 'tar' }
if (-not $sshCmd) { $missing += 'ssh' }
if (-not $scpCmd) { $missing += 'scp' }
if ($missing.Count -gt 0) {
    throw ("Missing command(s): {0}. Enable OpenSSH Client via Settings > Apps > Optional Features, then reopen PowerShell." -f ($missing -join ', '))
}

if (-not $IdentityFile) {
    $defaultKey = Join-Path $env:USERPROFILE '.ssh\dental_deploy'
    if (Test-Path $defaultKey) { $IdentityFile = $defaultKey }
}

Write-Host "[1/4] Staging payload (server + deploy + compose files, no node_modules/data/uploads) ..."
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $stage | Out-Null

$rootFiles = @(
    'Dockerfile', 'Caddyfile',
    'docker-compose.yml', 'docker-compose.dev.yml',
    '.env.example', '.dockerignore'
)
foreach ($f in $rootFiles) {
    $from = Join-Path $projectRoot $f
    if (-not (Test-Path $from)) { throw "missing file: $from" }
    Copy-Item $from (Join-Path $stage $f) -Force
}
Copy-Item (Join-Path $projectRoot 'deploy') (Join-Path $stage 'deploy') -Recurse -Force

# robocopy keeps the mirror small and is Unicode-safe (unlike bsdtar).
$null = robocopy (Join-Path $projectRoot 'server') (Join-Path $stage 'server') /E /XD node_modules data uploads /XF .env /NFL /NDL /NJH /NJS /NP
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with code $LASTEXITCODE" }

Write-Host "[2/4] Creating archive ..."
Remove-Item $archive -Force -ErrorAction SilentlyContinue
& $tarCmd -czf $archive -C $stage .
if ($LASTEXITCODE -ne 0) { throw "tar failed (exit $LASTEXITCODE)" }

$listing = & $tarCmd -tzf $archive
if ($LASTEXITCODE -ne 0) { throw 'cannot read the created archive' }
foreach ($need in @('./Dockerfile', './docker-compose.dev.yml', './server/src/server.js', './deploy/setup-server.sh')) {
    if (-not ($listing -contains $need)) { throw "archive is incomplete, missing $need" }
}
if ($listing | Where-Object { $_ -match 'node_modules|server/data/|server/uploads/' }) {
    throw 'archive still contains runtime files, aborting'
}
$sizeMb = [math]::Round((Get-Item $archive).Length / 1MB, 2)
Write-Host ("      -> {0} ({1} MB, {2} entries)" -f $archive, $sizeMb, $listing.Count)

$sshOpts = @('-o', 'StrictHostKeyChecking=accept-new', '-o', "UserKnownHostsFile=$env:USERPROFILE\.ssh\known_hosts")
if ($IdentityFile) {
    $sshOpts += @('-i', $IdentityFile, '-o', 'IdentitiesOnly=yes')
}

Write-Host "[3/4] Uploading to $target ..."
& $scpCmd @sshOpts $archive "${target}:/tmp/dental.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "scp failed (exit $LASTEXITCODE)" }

Write-Host "[4/4] Extracting on server to $RemoteDir ..."
$remote = "mkdir -p $RemoteDir && tar -xzf /tmp/dental.tar.gz -C $RemoteDir && rm -f /tmp/dental.tar.gz && find $RemoteDir/deploy -name '*.sh' -exec sed -i 's/\r`$//' {} + && chmod +x $RemoteDir/deploy/*.sh && echo OK"
& $sshCmd @sshOpts $target $remote
if ($LASTEXITCODE -ne 0) { throw "remote extract failed (exit $LASTEXITCODE)" }

Write-Host ''
Write-Host 'Done. Next, on the server:'
Write-Host "  cd $RemoteDir"
Write-Host '  bash deploy/setup-server.sh'
Write-Host '  cp .env.example .env && sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env'
Write-Host '  docker compose -f docker-compose.dev.yml up -d --build'
Write-Host '  bash deploy/check.sh'

if (-not $KeepLocal) {
    Remove-Item $archive -Force -ErrorAction SilentlyContinue
    Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
}
