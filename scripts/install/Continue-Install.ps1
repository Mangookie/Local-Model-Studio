param([int]$MediaProcess,[int]$TextProcess,[int]$VideoProcess)
$ErrorActionPreference='Continue'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$log=Join-Path $root 'logs\completion.log'
function Save($text){Add-Content -LiteralPath $log "$(Get-Date -Format s) $text"}
foreach ($processId in @($MediaProcess,$VideoProcess)) {
    if ($processId -gt 0) { Wait-Process -Id $processId -ErrorAction SilentlyContinue }
}
Save 'Initial background downloads finished. Checking missing components.'
& (Join-Path $root 'scripts\install\Install-LocalAI.ps1') -SkipOllamaArchive -SkipModelPulls
& (Join-Path $root 'scripts\install\Install-VideoTools.ps1')
& (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1')
if($TextProcess -gt 0){Wait-Process -Id $TextProcess -ErrorAction SilentlyContinue}
try {
    $key=(Get-Content -LiteralPath (Join-Path $root 'data\access-token.txt') -Raw).Trim()
    $catalog=Invoke-RestMethod 'http://127.0.0.1:8787/v1/models' -Headers @{Authorization="Bearer $key"} -TimeoutSec 15
    foreach($model in $catalog.data){Save ("{0}: {1}" -f $model.id, $(if($model.installed){'files present'}else{'missing'}))}
} catch { Save "Catalog check failed: $($_.Exception.Message)" }
Save 'Install verification finished. Generation tests are separate.'
