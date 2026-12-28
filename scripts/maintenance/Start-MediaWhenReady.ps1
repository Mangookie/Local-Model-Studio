$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$deadline=(Get-Date).AddHours(4)
$python=Join-Path $root 'local-ai\tools\ComfyUI_windows_portable\python_embeded\python.exe'
$installLog=Join-Path $root 'logs\install.log'
$motionLog=Join-Path $root 'logs\video-install.log'
while((Get-Date) -lt $deadline) {
    $runtimeReady=(Test-Path -LiteralPath $python) -and (Select-String -LiteralPath $installLog -Pattern 'OK ComfyUI for GTX 1060' -Quiet -ErrorAction SilentlyContinue)
    $motionReady=(Test-Path -LiteralPath $motionLog) -and (Select-String -LiteralPath $motionLog -Pattern 'AnimateDiff code installed|AnimateDiff failed' -Quiet -ErrorAction SilentlyContinue)
    if($runtimeReady -and $motionReady){& (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1');exit}
    Start-Sleep -Seconds 15
}
