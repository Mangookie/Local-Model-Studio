param([switch]$NoBrowser)
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$baseUrl='http://127.0.0.1:8787'
. (Join-Path $root 'launcher\Studio-BrowserUrl.ps1')
& (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1')
$ready=$false
for($i=0;$i -lt 15;$i++){
    try{if((Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/healthz" -TimeoutSec 2).StatusCode -eq 200){$ready=$true;break}}catch{}
    Start-Sleep -Seconds 1
}
if(!$ready){throw 'Local AI Studio is not ready. Check the launcher service status.'}
# Opening Studio must never silently expose an access key through the system clipboard.
if(-not $NoBrowser){Start-Process (Resolve-StudioBrowserUrl -Root $root -LocalUrl $baseUrl)}
Write-Host 'Local AI Studio is ready. Use the launcher or the protected key panel to copy a key explicitly.'