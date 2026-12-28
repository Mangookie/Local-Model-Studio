$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
& (Join-Path $root 'scripts\maintenance\Migrate-LocalRuntime.ps1')
New-Item -ItemType Directory -Force (Join-Path $root 'logs'),(Join-Path $root 'local-ai\install-cache') | Out-Null
$log=Join-Path $root 'logs\video-install.log'
function Save($text){ Add-Content -LiteralPath $log "$(Get-Date -Format s) $text"; Write-Host $text }
$archive=Join-Path $root 'local-ai\install-cache\ffmpeg.zip'
$target=Join-Path $root 'local-ai\tools\ffmpeg'
try {
    if (-not (Test-Path -LiteralPath (Join-Path $target 'ffmpeg.exe'))) {
        if(-not (Test-Path -LiteralPath $archive)){
            & curl.exe -fL --retry 3 -C - -o "$archive.part" 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
            if ($LASTEXITCODE -ne 0) { throw 'FFmpeg download failed' }
            Move-Item -LiteralPath "$archive.part" -Destination $archive -Force
        }
        New-Item -ItemType Directory -Force $target | Out-Null
        & 'C:\Program Files\7-Zip\7z.exe' x $archive "-o$target" -y -bso0 -bsp0
        if($LASTEXITCODE -ne 0){throw 'FFmpeg extraction failed'}
        $binary=Get-ChildItem -LiteralPath $target -Recurse -Filter ffmpeg.exe | Select-Object -First 1
        if (-not $binary) { throw 'FFmpeg binary not found' }
        if ($binary.DirectoryName -ne $target) { Get-ChildItem -LiteralPath $binary.DirectoryName -Filter '*.exe' | Copy-Item -Destination $target -Force }
        Save 'FFmpeg installed'
    }
} catch { Save "FFmpeg failed: $($_.Exception.Message)" }
try {
    $comfy=Join-Path $root 'local-ai\tools\ComfyUI_windows_portable'
    $python=Join-Path $comfy 'python_embeded\python.exe'
    $deadline=(Get-Date).AddHours(4)
    while(-not (Test-Path -LiteralPath (Join-Path $comfy 'ComfyUI\main.py'))) {
        if((Get-Date) -ge $deadline){throw 'ComfyUI installation timeout'}
        Start-Sleep -Seconds 15
    }
    $custom=Join-Path $comfy 'ComfyUI\custom_nodes\ComfyUI-AnimateDiff-Evolved'
    if(-not (Test-Path -LiteralPath (Join-Path $custom '__init__.py'))) {
        & git.exe clone --depth 1 'https://github.com/Kosinkadink/ComfyUI-AnimateDiff-Evolved.git' $custom
        if($LASTEXITCODE -ne 0){throw 'AnimateDiff clone failed'}
    }
    if(Test-Path -LiteralPath (Join-Path $custom 'requirements.txt')) {
        & $python -m pip install -r (Join-Path $custom 'requirements.txt')
        if($LASTEXITCODE -ne 0){throw 'AnimateDiff dependencies failed'}
    }
    Save 'AnimateDiff code installed'
} catch { Save "AnimateDiff failed: $($_.Exception.Message)" }
