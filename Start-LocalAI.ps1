param([switch]$StartMedia,[switch]$StartText)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$env:OLLAMA_HOST = '127.0.0.1:11434'
$env:OLLAMA_MODELS = Join-Path $root 'models\ollama'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_MAX_LOADED_MODELS = '1'
$env:OLLAMA_NUM_PARALLEL = '1'
$env:OLLAMA_CONTEXT_LENGTH = '2048'
$env:OLLAMA_KEEP_ALIVE = '0'
if(-not $env:LOCAL_AI_CPU_ONLY){$env:LOCAL_AI_CPU_ONLY = '1'}
$env:OPENBLAS_NUM_THREADS = '2'
$env:OMP_NUM_THREADS = '4'
New-Item -ItemType Directory -Force (Join-Path $root 'logs'), $env:OLLAMA_MODELS | Out-Null
function Start-LocalProcess($Executable, $Arguments, $Name, $Port, $WorkingDirectory) {
    try { $test = New-Object Net.Sockets.TcpClient('127.0.0.1', $Port); $test.Dispose(); return } catch {}
    if (-not (Test-Path -LiteralPath $Executable)) { Write-Host "$Name is still being installed"; return }
    Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $root "logs\$Name.log") -RedirectStandardError (Join-Path $root "logs\$Name.error.log") | Out-Null
}
if($StartText){Start-LocalProcess (Join-Path $root 'tools\ollama\ollama.exe') 'serve' 'ollama' 11434 $root}
$comfy = Join-Path $root 'tools\ComfyUI_windows_portable'
if($StartMedia){Start-LocalProcess (Join-Path $comfy 'python_embeded\python.exe') '-s ..\..\app\comfy_bootstrap.py --listen 127.0.0.1 --port 8188 --lowvram --disable-pinned-memory --disable-async-offload --disable-auto-launch --preview-method none --disable-all-custom-nodes --whitelist-custom-nodes ComfyUI-AnimateDiff-Evolved --disable-partner-nodes' 'comfyui' 8188 $comfy}
$node = (Get-Command node.exe).Source
Start-LocalProcess $node ('"' + (Join-Path $root 'app\server.mjs') + '"') 'studio' 8787 $root
Write-Host 'Local AI Studio: http://127.0.0.1:8787'
