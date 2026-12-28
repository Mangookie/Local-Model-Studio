$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$log=Join-Path $root 'logs\remote.log'
$tailscale='C:\Program Files\Tailscale\tailscale.exe'
if(-not (Test-Path -LiteralPath $tailscale)){throw 'Tailscale is not installed'}
$deadline=(Get-Date).AddHours(8)
do {
    try { $state=(& $tailscale status --json | ConvertFrom-Json).BackendState }
    catch { $state='Unknown' }
    if($state -eq 'Running'){break}
    Start-Sleep -Seconds 15
} while((Get-Date) -lt $deadline)
if($state -ne 'Running'){Add-Content -LiteralPath $log 'Pending: sign in to Tailscale';exit 1}
$existing=& $tailscale serve status --json
if($existing -match '"443"\s*:' -or $existing -match ':443"'){
    Add-Content -LiteralPath $log 'Existing HTTPS service detected. Review configuration before changing it.'
    exit 1
}
& $tailscale serve --bg 8787 2>&1 | Tee-Object -FilePath $log
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
& $tailscale serve status | Tee-Object -FilePath $log -Append
