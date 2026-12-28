$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$log=Join-Path $root 'logs\media-repair.log'
$python=Join-Path $root 'local-ai\tools\ComfyUI_windows_portable\python_embeded\python.exe'
$env:OPENBLAS_NUM_THREADS='2'
$env:OMP_NUM_THREADS='4'
function Save($text){Add-Content -LiteralPath $log "$(Get-Date -Format s) $text"}
function Ready {
    if(Get-Process -Name 'dota2' -ErrorAction SilentlyContinue){return $false}
    $ram=(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB
    $gpu=[int]((& nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits | Select-Object -First 1).Trim())
    return ($ram -ge 3.5 -and $gpu -ge 1400)
}
Save 'Waiting for idle computer before media initialization and smoke tests.'
$deadline=(Get-Date).AddHours(12)
while(-not (Ready)){
    if((Get-Date) -ge $deadline){Save 'Deferred: insufficient resources';exit}
    Start-Sleep -Seconds 30
}
try {
    Save 'Checking SciPy and PyTorch'
    & $python -u -c 'import numpy, scipy; print(numpy.__version__, scipy.__version__); import scipy.stats; import torch; print(torch.__version__, torch.cuda.is_available())' 2>&1 | Tee-Object -FilePath $log -Append
    if($LASTEXITCODE -ne 0){
        Save 'Reinstalling SciPy from PyPI'
        & $python -m pip install --no-deps --force-reinstall scipy==1.18.1
        if($LASTEXITCODE -ne 0){throw 'SciPy reinstall failed'}
        & $python -u -c 'import scipy.stats; import torch; print(torch.__version__, torch.cuda.is_available())'
        if($LASTEXITCODE -ne 0){throw 'SciPy import still fails after reinstall'}
    }
    & (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1') -StartMedia
    $ready=$false
    for($i=0;$i -lt 24;$i++){
        try { $null=Invoke-RestMethod 'http://127.0.0.1:8188/system_stats' -TimeoutSec 5; $ready=$true;break } catch { Start-Sleep -Seconds 5 }
    }
    if(-not $ready){throw 'ComfyUI did not respond; inspect comfyui.error.log'}
    Save 'ComfyUI API online'
    if(-not(Ready)){Save 'Generation test postponed because computer became busy';exit}
    $key=(Get-Content -LiteralPath (Join-Path $root 'data\access-token.txt') -Raw).Trim()
    $body=@{model='DreamShaper_8_pruned.safetensors';prompt='A small red apple on a white table, natural daylight';width=384;height=384;fast=$true}
    $headers=@{Authorization="Bearer $key"}
    $job=Invoke-RestMethod 'http://127.0.0.1:8787/v1/images/generations' -Headers $headers -Method Post -ContentType 'application/json' -Body ($body|ConvertTo-Json -Compress)
    while($job.state -in @('queued','running')) {
        Start-Sleep -Seconds 8
        $job=Invoke-RestMethod ("http://127.0.0.1:8787/v1/jobs/"+$job.id) -Headers $headers -TimeoutSec 20
    }
    Save ("Image smoke test: "+($job|ConvertTo-Json -Compress -Depth 6))
} catch { Save "Media repair: $($_.Exception.Message)" }
