$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$log=Join-Path $root 'logs\pending-media-tests.log'
$validationFile=Join-Path $root 'data\model-validation.json'
$key=(Get-Content -LiteralPath (Join-Path $root 'data\access-token.txt') -Raw).Trim()
$headers=@{Authorization="Bearer $key"}
$base='http://127.0.0.1:8787/v1'

function Save($text){Add-Content -LiteralPath $log "$(Get-Date -Format s) $text"}
function Record($modelId,$state,$note){
    $current=Get-Content -LiteralPath $validationFile -Encoding UTF8 -Raw | ConvertFrom-Json
    $current | Add-Member -NotePropertyName $modelId -NotePropertyValue ([pscustomobject]@{state=$state;note=$note}) -Force
    $temp="$validationFile.tmp"
    [IO.File]::WriteAllText($temp,($current|ConvertTo-Json -Depth 6),(New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temp -Destination $validationFile -Force
}
function RunJob($route,$body){
    $job=Invoke-RestMethod "$base$route" -Headers $headers -Method Post -ContentType 'application/json; charset=utf-8' -Body ($body|ConvertTo-Json -Compress -Depth 5) -TimeoutSec 30
    while($job.state -in @('queued','running')) {
        Start-Sleep -Seconds 8
        $job=Invoke-RestMethod "$base/jobs/$($job.id)" -Headers $headers -TimeoutSec 30
    }
    return $job
}
function Ready($needsGpu){
    if(Get-Process -Name 'dota2' -ErrorAction SilentlyContinue){return $false}
    $ram=(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB
    if($ram -lt 3){return $false}
    if($needsGpu){
        $gpu=[int]((& nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits | Select-Object -First 1).Trim())
        if($gpu -lt 1400){return $false}
    }
    return $true
}

$pending=@('silero-ru','animatediff')
$deadline=(Get-Date).AddHours(12)
Save 'Waiting for the remaining media model weights.'
while($pending.Count -gt 0 -and (Get-Date) -lt $deadline) {
    foreach($modelId in @($pending)){
        $available=switch($modelId){
            'silero-ru' {(Test-Path -LiteralPath (Join-Path $root 'local-ai\models\speech-synthesis\silero-v5-ru.pt')) -or (Test-Path -LiteralPath (Join-Path $root 'local-ai\models\silero-v5-ru.pt'))}
            'animatediff' {Test-Path -LiteralPath (Join-Path $root 'local-ai\tools\ComfyUI_windows_portable\ComfyUI\models\animatediff_models\mm_sd_v15_v2.safetensors')}
        }
        if(-not $available -or -not(Ready ($modelId -eq 'animatediff'))){continue}
        try {
            $job=switch($modelId){
                'silero-ru' {RunJob '/audio/speech' @{prompt='Проверка локального синтеза речи. Добро пожаловать!'}}
                'animatediff' {RunJob '/video/generate' @{model='DreamShaper_8_pruned.safetensors';prompt='A small red ball rolls on a pale table, simple animation'}}
            }
            if($job.state -eq 'done'){
                Record $modelId 'passed' "Проверено через единый API. Результат: $($job.result.file)"
                Save "$modelId passed: $($job.result.file)"
            } else {
                Record $modelId 'error' ("Проверка: "+$job.error)
                Save "$modelId failed: $($job.error)"
            }
        } catch {Save "$modelId test failed: $($_.Exception.Message)"}
        $pending=@($pending | Where-Object {$_ -ne $modelId})
    }
    if($pending.Count -gt 0){Start-Sleep -Seconds 30}
}
Save ("Pending tests remaining: "+($pending -join ', '))
