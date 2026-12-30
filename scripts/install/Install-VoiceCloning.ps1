param([switch]$VerifyOnly)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$tools=Join-Path $root 'local-ai/tools/chatterbox'
$package=Join-Path $tools 'chatterbox_addon'
$models=Join-Path $root 'local-ai/models/speech-synthesis/chatterbox'
$commit='254cc03f644cd72be00b27750bad56aa4637524c'
$sourceBase="https://raw.githubusercontent.com/Subtitld/addon-chatterbox/$commit"
$source=@{
 '__init__.py'='D992A0FFC52DE73D76660F173246AEE51F233E0037B056037135D7907CA32CC1'
 'dsp.py'='6EECC8CFB9FDA4B15580DF6CED0A5EF720FF085AFCC693119754494D58165C8C'
 'engine.py'='9A4FDD6495B280021EB25975ED964E81A478DAF1D84F05F018D555323C7F6307'
 'numbers.py'='A817970FADC6D86D8CDB310A89B25113D63DE9DAB105508E6E7FE2FE6FB018EA'
 'onnxdata.py'='897B9A12021960999743A5B0FC9F83D5B39E12FD7FF8CD02CF8D044212A7A6D7'
 'pins.json'='C9D9CB228F2B9E172FC969438FE27C22E8DA08B73870416CBB267157023AC8DD'
 'text.py'='9D6075E6EED4B265E62D3FB7CD7665DF1CA0781E1ADC4194C45EC694AF091F24'
}
function Verify-Asset([string]$Path,[string]$Hash,[long]$Length=-1){
 if(!(Test-Path -LiteralPath $Path -PathType Leaf)){return $false}
 $info=Get-Item -LiteralPath $Path
 if($info.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Refusing linked asset: $Path"}
 if($Length -ge 0 -and $info.Length -ne $Length){return $false}
 return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $Hash
}
function Ensure-SafeDir([string]$Path){
 $full=[IO.Path]::GetFullPath($Path)
 if(!$full.StartsWith($root+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw "Path outside project"}
 $parent=Split-Path -Parent $full
 if($parent -ne $root){Ensure-SafeDir $parent}
 if(!(Test-Path -LiteralPath $full)){if($VerifyOnly){throw "Directory missing: $full"};New-Item -ItemType Directory -Path $full|Out-Null}
 $item=Get-Item -LiteralPath $full
 if(!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "Refusing linked directory: $full"}
}
function Ensure-Asset([string]$Url,[string]$Path,[string]$Hash,[long]$Length=-1){
 Ensure-SafeDir (Split-Path -Parent $Path)
 if(Verify-Asset $Path $Hash $Length){Write-Host "Verified: $Path";return}
 if($VerifyOnly){throw "Missing or corrupt asset: $Path"}
 if(Test-Path -LiteralPath $Path){throw "Existing asset failed verification; move it out manually: $Path"}
 $temp=$Path+'.download-'+[guid]::NewGuid().ToString('N')
 try{
  Write-Host "Downloading: $Url"
  & curl.exe --fail --location --proto '=https' --proto-redir '=https' --retry 4 --retry-delay 2 --connect-timeout 30 --max-time 2400 --silent --show-error --output $temp $Url
  if($LASTEXITCODE -ne 0){throw "Download failed: $Url"}
  if(!(Verify-Asset $temp $Hash $Length)){throw "SHA256 or size check failed: $Url"}
  Move-Item -LiteralPath $temp -Destination $Path
 }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}}
}
foreach($name in $source.Keys){Ensure-Asset "$sourceBase/chatterbox_addon/$name" (Join-Path $package $name) $source[$name]}
Ensure-Asset "$sourceBase/LICENSE" (Join-Path $tools 'LICENSE') '052CA2D6000D6DC93097B152FD8B4CE14EECB4DDF03C4F5B90335FE04094E8CD'
$pins=Get-Content -Raw -LiteralPath (Join-Path $package 'pins.json')|ConvertFrom-Json
foreach($repoKey in @('multilingual','turbo')){
 $repo=$pins.$repoKey
 foreach($file in $repo.files){
  if($repoKey -eq 'turbo' -and $file.path -notin @('onnx/conditional_decoder_q4.onnx','onnx/conditional_decoder_q4.onnx_data')){continue}
  Ensure-Asset ("https://huggingface.co/"+$repo.repo+"/resolve/"+$repo.revision+"/"+$file.path) (Join-Path (Join-Path $models $repoKey) $file.path) $file.sha256 $file.size
 }
}
if(!$VerifyOnly){
 $state=Join-Path $models 'verified-assets.json'
 if(Test-Path -LiteralPath $state){$old=Get-Item -LiteralPath $state;if($old.Attributes -band [IO.FileAttributes]::ReparsePoint -or $old.PSIsContainer){throw 'Unsafe verification state'}}
 $temp=$state+'.tmp-'+[guid]::NewGuid().ToString('N')
 try{[IO.File]::WriteAllText($temp,'{"version":1,"sourceCommit":"254cc03f644cd72be00b27750bad56aa4637524c","pinsSha256":"c9d9cb228f2b9e172fc969438fe27c22e8da08b73870416cbb267157023ac8dd"}',[Text.UTF8Encoding]::new($false));Move-Item -LiteralPath $temp -Destination $state -Force}finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}}
}
Write-Host 'Chatterbox pinned assets verified. Run app/voice_clone_worker.py --status with the existing Studio embedded Python.'
