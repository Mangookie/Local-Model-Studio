param([switch]$Preview)
# Same-volume moves of only the known Studio artifacts. Existing destinations
# are never overwritten, linked, or copied. On a failure, undo this run's moves.
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$base=Join-Path $root 'local-ai'
$models=Join-Path $base 'models'
$comfy=Join-Path $base 'tools\ComfyUI_windows_portable\ComfyUI\models'
$files=[ordered]@{
 'whisper-small'='speech-recognition\whisper-small'
 'silero-v5-ru.pt'='speech-synthesis\silero-v5-ru.pt'
 'silero-v5-cis-base-nostress.pt'='speech-synthesis\silero-v5-cis-base-nostress.pt'
 'silero-v3-en.pt'='speech-synthesis\silero-v3-en.pt'
 'Qwen3.8-27B-Q2_K.gguf'='language\Qwen3.8-27B-Q2_K.gguf'
 'sd15-onnx-microsoft-d7c229b'='image-generation\sd15-onnx-microsoft-d7c229b'
}
$comfyFiles=[ordered]@{
 'checkpoints\DreamShaper_8_pruned.safetensors'='image-generation\checkpoints\DreamShaper_8_pruned.safetensors'
 'checkpoints\Realistic_Vision_V6.0_NV_B1.safetensors'='image-generation\checkpoints\Realistic_Vision_V6.0_NV_B1.safetensors'
 'loras\lcm-lora-sdv1-5.safetensors'='image-generation\loras\lcm-lora-sdv1-5.safetensors'
 'vae\vae-ft-mse-840000-ema-pruned.safetensors'='image-generation\vae\vae-ft-mse-840000-ema-pruned.safetensors'
 'diffusion_models\qwen_image_2.1_turbo_int8_convrot.safetensors'='image-generation\diffusion_models\qwen_image_2.1_turbo_int8_convrot.safetensors'
 'text_encoders\qwen3vl_8b_int8_convrot.safetensors'='image-generation\text_encoders\qwen3vl_8b_int8_convrot.safetensors'
 'vae\qwen_image_2.1_vae_bf16.safetensors'='image-generation\vae\qwen_image_2.1_vae_bf16.safetensors'
 'animatediff_models\mm_sd_v15_v2.safetensors'='video-generation\animatediff_models\mm_sd_v15_v2.safetensors'
}
function SafePath([string]$p) {
 $p=[IO.Path]::GetFullPath($p)
 if(!$p.StartsWith($base+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Path outside Local AI storage'}
 $cursor=$p
 while($cursor.StartsWith($base,[StringComparison]::OrdinalIgnoreCase)){
   if(Test-Path -LiteralPath $cursor){$x=Get-Item -LiteralPath $cursor -Force;if(($x.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Resolve-Path -LiteralPath $cursor).Path -ine $cursor){throw 'Unsafe path: reparse point'} }
   if($cursor -ieq $base){break};$cursor=Split-Path -Parent $cursor
 }
 return $p
}
function Tally([string]$p){
 $x=Get-Item -LiteralPath (SafePath $p) -Force
 if(!$x.PSIsContainer){return "1/$($x.Length)"}
 $stack=[Collections.Generic.Stack[string]]::new();$stack.Push($p);[long]$count=0;[long]$bytes=0
 while($stack.Count){$d=$stack.Pop();foreach($item in Get-ChildItem -LiteralPath $d -Force){if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Model contains link; refusing move'};if($item.PSIsContainer){$stack.Push($item.FullName)}else{$count++;$bytes+=$item.Length}}}
 return "$count/$bytes"
}
$plan=@()
foreach($src in $files.Keys){$from=SafePath (Join-Path $models $src);$to=SafePath (Join-Path $models $files[$src]);if(Test-Path -LiteralPath $from){if(Test-Path -LiteralPath $to){throw "Existing destination: $($files[$src])"};$plan+=@([pscustomobject]@{From=$from;To=$to;Tally=(Tally $from)})}}
foreach($src in $comfyFiles.Keys){$from=SafePath (Join-Path $comfy $src);$to=SafePath (Join-Path $models $comfyFiles[$src]);if(Test-Path -LiteralPath $from){if(Test-Path -LiteralPath $to){throw "Existing destination: $($comfyFiles[$src])"};$plan+=@([pscustomobject]@{From=$from;To=$to;Tally=(Tally $from)})}}
if($Preview){$plan|Select-Object From,To,Tally;return}
if(!$plan.Count){Write-Host 'Model folders are already migrated.';return}
foreach($port in @(8787,8188)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw 'Stop Studio and ComfyUI before migrating models.'}}
$owned=@(Get-CimInstance Win32_Process|Where-Object {$_.ExecutablePath -and $_.ExecutablePath.StartsWith($base+'\tools\ComfyUI_windows_portable\',[StringComparison]::OrdinalIgnoreCase)})
if($owned.Count){throw 'A media or speech worker is still running; retry when idle.'}
$moved=@()
try{
 foreach($x in $plan){
   $source=SafePath $x.From;$target=SafePath $x.To;$parent=SafePath (Split-Path -Parent $target)
   if(Test-Path -LiteralPath $target){throw 'Destination appeared'}
   if(!(Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Path $parent -Force|Out-Null};$null=SafePath $parent
   Move-Item -LiteralPath $source -Destination $target
   $moved+=@($x)
   if((Tally $target) -ne $x.Tally){throw 'Model size/count mismatch'}
 }
}catch{
 foreach($x in @($moved|Sort-Object From -Descending)){
   if((Test-Path -LiteralPath $x.To) -and !(Test-Path -LiteralPath $x.From)){Move-Item -LiteralPath (SafePath $x.To) -Destination (SafePath $x.From)}
 }
 throw
}
$plan|Select-Object From,To,Tally
Write-Host "Migrated $($moved.Count) known model artifacts; shared Ollama store and engine-bundled models untouched."
