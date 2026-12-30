param([switch]$SkipOllamaArchive,[switch]$SkipModelPulls,[switch]$OnlyModelPulls,[switch]$RuntimeOnly)
$ErrorActionPreference = 'Stop'
$root = (Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
& (Join-Path $root 'scripts\maintenance\Migrate-LocalRuntime.ps1')
$downloads = Join-Path $root 'local-ai\install-cache'
$tools = Join-Path $root 'local-ai\tools'
$models = Join-Path $root 'local-ai\models'
New-Item -ItemType Directory -Force $downloads,$tools,$models,(Join-Path $root 'logs') | Out-Null
$log = Join-Path $root 'logs\install.log'
function Log($Message) { $line = "$(Get-Date -Format s) $Message"; Add-Content -LiteralPath $log $line; Write-Host $line }
function Download($Url,$Destination) {
    if (Test-Path -LiteralPath $Destination) { Log "Already downloaded: $Destination"; return }
    New-Item -ItemType Directory -Force (Split-Path -Parent $Destination) | Out-Null
    $partial = "$Destination.part"
    Log "Downloading $Url"
    & curl.exe -fL --retry 3 --connect-timeout 30 -C - -o $partial $Url
    if ($LASTEXITCODE -ne 0) { throw "Download failed: $Url" }
    Move-Item -LiteralPath $partial -Destination $Destination
    Log "Downloaded: $Destination"
}
function Step($StageLabel,[scriptblock]$Action) {
    try { Log "START $StageLabel"; & $Action; Log "OK $StageLabel" }
    catch { Log "FAILED $StageLabel - $($_.Exception.Message)" }
}
function ExtractZip($Archive,$Destination) {
    if($Archive.EndsWith('.zip',[StringComparison]::OrdinalIgnoreCase)){
        Expand-Archive -LiteralPath $Archive -DestinationPath $Destination -Force
        return
    }
    New-Item -ItemType Directory -Force $Destination | Out-Null
    & 'C:\Program Files\7-Zip\7z.exe' x $Archive "-o$Destination" -y -bso0 -bsp0
    if ($LASTEXITCODE -ne 0) { throw "Archive extraction failed: $Archive" }
}
$ollamaZip = Join-Path $downloads 'ollama-windows-amd64.zip'
$ollamaExe = Join-Path $tools 'ollama\ollama.exe'
Step 'Ollama runtime' {
    if (-not (Test-Path -LiteralPath $ollamaExe)) {
        if (-not $SkipOllamaArchive) { Download 'https://github.com/ollama/ollama/releases/latest/download/ollama-windows-amd64.zip' $ollamaZip }
        ExtractZip $ollamaZip (Join-Path $tools 'ollama')
        if (-not (Test-Path -LiteralPath $ollamaExe)) { throw 'Ollama binary not found' }
    }
}
& (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1') -StartText
if ($RuntimeOnly) { if(!(Test-Path -LiteralPath $ollamaExe)){throw "Ollama runtime installation failed"}; Log "Runtime ready; add models in Studio when needed."; exit 0 }
$env:OLLAMA_HOST='127.0.0.1:11434'
$env:OLLAMA_MODELS=Join-Path $models 'ollama'
$env:OLLAMA_NO_CLOUD='1'
if (-not $SkipModelPulls -and (Test-Path -LiteralPath $ollamaExe)) {
    foreach ($modelTag in @('qwen2.5-coder:1.5b','qwen3.5:4b','qwen3.5:9b','qwen2.5-coder:7b','gemma4:12b-it-q4_K_M','qwen2.5-coder:14b','gpt-oss:20b','qwen4:35b-a3b')) {
        Step "Ollama model $modelTag" {
            & $ollamaExe pull $modelTag
            if ($LASTEXITCODE -ne 0) { throw "Ollama pull failed: $modelTag" }
        }
    }
}
if ($OnlyModelPulls) { exit }
Step 'ComfyUI for GTX 1060' {
    $comfyArchive=Join-Path $downloads 'ComfyUI-cu126.7z'
    $comfyRoot=Join-Path $tools 'ComfyUI_windows_portable'
    if (-not (Test-Path -LiteralPath (Join-Path $comfyRoot 'python_embeded\python.exe'))) {
        Download 'https://github.com/Comfy-Org/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia_cu126.7z' $comfyArchive
        & 'C:\Program Files\7-Zip\7z.exe' x $comfyArchive "-o$tools" -y
        if ($LASTEXITCODE -ne 0) { throw 'ComfyUI extract failed' }
    }
}
& (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1') -StartText
$comfyModels=Join-Path $models 'image-generation'
$videoModels=Join-Path $models 'video-generation'
Step 'Realistic Vision V6' { Download 'https://huggingface.co/SG161222/Realistic_Vision_V6.0_B1_noVAE/resolve/main/Realistic_Vision_V6.0_NV_B1.safetensors' (Join-Path $comfyModels 'checkpoints\Realistic_Vision_V6.0_NV_B1.safetensors') }
Step 'DreamShaper 8' { Download 'https://huggingface.co/Lykon/DreamShaper/resolve/main/DreamShaper_8_pruned.safetensors' (Join-Path $comfyModels 'checkpoints\DreamShaper_8_pruned.safetensors') }
Step 'SD 1.5 LCM LoRA' { Download 'https://huggingface.co/latent-consistency/lcm-lora-sdv1-5/resolve/main/pytorch_lora_weights.safetensors' (Join-Path $comfyModels 'loras\lcm-lora-sdv1-5.safetensors') }
Step 'SD 1.5 VAE' { Download 'https://huggingface.co/stabilityai/sd-vae-ft-mse-original/resolve/main/vae-ft-mse-840000-ema-pruned.safetensors' (Join-Path $comfyModels 'vae\vae-ft-mse-840000-ema-pruned.safetensors') }
Step 'AnimateDiff motion weights' { Download 'https://huggingface.co/guoyww/animatediff/resolve/9cfaa8a83b89eec48b4b0ee8c970e8b9f69f2089/mm_sd_v15_v2.safetensors' (Join-Path $videoModels 'animatediff_models\mm_sd_v15_v2.safetensors') }
Step 'Real-ESRGAN' {
    $source=Join-Path $downloads 'realesrgan-windows.zip'
    $dest=Join-Path $tools 'realesrgan'
    Download 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip' $source
    if (-not (Test-Path -LiteralPath (Join-Path $dest 'realesrgan-ncnn-vulkan.exe'))) { ExtractZip $source $dest }
    $binary=Get-ChildItem $dest -Recurse -Filter realesrgan-ncnn-vulkan.exe | Select-Object -First 1
    if (-not $binary) { throw 'Real-ESRGAN binary not found' }
    if ($binary.DirectoryName -ne $dest) { Get-ChildItem -LiteralPath $binary.DirectoryName | Copy-Item -Destination $dest -Recurse -Force }
}
Step 'RIFE' {
    $release=Invoke-RestMethod 'https://api.github.com/repos/nihui/rife-ncnn-vulkan/releases/latest'
    $asset=$release.assets | Where-Object name -Match 'windows.*\.zip$' | Select-Object -First 1
    if (-not $asset) { throw 'RIFE Windows package not found' }
    $archive=Join-Path $downloads $asset.name
    $dest=Join-Path $tools 'rife'
    Download $asset.browser_download_url $archive
    if (-not (Test-Path -LiteralPath (Join-Path $dest 'rife-ncnn-vulkan.exe'))) { ExtractZip $archive $dest }
    $binary=Get-ChildItem $dest -Recurse -Filter rife-ncnn-vulkan.exe | Select-Object -First 1
    if (-not $binary) { throw 'RIFE binary not found' }
    if ($binary.DirectoryName -ne $dest) { Get-ChildItem -LiteralPath $binary.DirectoryName | Copy-Item -Destination $dest -Recurse -Force }
}
Step 'Audio dependencies' {
    $python=Join-Path $tools 'ComfyUI_windows_portable\python_embeded\python.exe'
    & $python -m pip install faster-whisper soundfile
    if ($LASTEXITCODE -ne 0) { throw 'Audio dependencies failed' }
}
Step 'Offline OCR' { & (Join-Path $root 'app\install-ocr.ps1') }
Step 'Whisper Small' {
    $dir=Join-Path $models 'speech-recognition\whisper-small'
    foreach ($file in @('config.json','model.bin','tokenizer.json','vocabulary.txt')) { Download "https://huggingface.co/Systran/faster-whisper-small/resolve/main/$file" (Join-Path $dir $file) }
}
Step 'Whisper Base (fast calls)' {
    $dir=Join-Path $models 'speech-recognition\whisper-base'
    $revision='ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66'
    $sizes=[ordered]@{'config.json'=2309;'model.bin'=145217532;'tokenizer.json'=2203239;'vocabulary.txt'=459861}
    foreach($file in $sizes.Keys){$target=Join-Path $dir $file;Download "https://huggingface.co/Systran/faster-whisper-base/resolve/$revision/$file" $target;if((Get-Item -LiteralPath $target).Length -ne $sizes[$file]){throw 'Whisper Base file size differs from pinned release'}}
    if((Get-FileHash -LiteralPath (Join-Path $dir 'model.bin') -Algorithm SHA256).Hash -ine 'd01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9'){throw 'Whisper Base hash differs from pinned release'}
    # The protected worker validates all four pinned files before loading Base.
}
Step 'Silero Russian v5' { Download 'https://models.silero.ai/models/tts/ru/v5_ru.pt' (Join-Path $models 'speech-synthesis\silero-v5-ru.pt') }
Step 'Qwen 3.8 27B Q2 K' { Download 'https://huggingface.co/bartowski/Qwen3.8-27B-GGUF/resolve/main/Qwen3.8-27B-Q2_K.gguf' (Join-Path $models 'language\Qwen3.8-27B-Q2_K.gguf') }
Step 'Qwen3.8 import into Ollama' {
    & $ollamaExe create 'qwen3.8:27b-q2' -f (Join-Path $root 'local-ai\config\models\Qwen3.8.Modelfile')
    if ($LASTEXITCODE -ne 0) { throw 'Ollama GGUF import failed' }
}
& (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1') -StartText
Log 'Installation stages completed. Review FAILED entries and test models individually.'
