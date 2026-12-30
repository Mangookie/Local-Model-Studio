param([switch]$RefreshOnly)
# The Windows OCR recognizers are local OS capabilities. Reuse the installed
# embeddable Python/Pillow from the media runtime; no model downloads or
# security-policy changes are required.
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$localAi=Join-Path $root 'local-ai'
$tools=Join-Path $localAi 'tools'
$ocr=Join-Path $tools 'ocr'
$runtime=Join-Path $ocr 'python312'

function Check-Path([string]$Path,[bool]$Directory) {
    $item=Get-Item -LiteralPath $Path -Force
    if([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Resolve-Path -LiteralPath $Path).Path -ine $Path){throw 'Unsafe OCR installation path.'}
}
function Ensure-Directory([string]$Path) {
    if(!(Test-Path -LiteralPath $Path)){New-Item -ItemType Directory -Path $Path -ErrorAction Stop|Out-Null}
    Check-Path $Path $true
}
function Install-File([string]$Temporary,[string]$Target) {
    if(Test-Path -LiteralPath $Target){
        Check-Path $Target $false
        $backup=Join-Path $ocr ('.backup-'+[guid]::NewGuid().ToString('N'))
        [IO.File]::Replace($Temporary,$Target,$backup)
        if(Test-Path -LiteralPath $backup){Remove-Item -LiteralPath $backup}
    }else{[IO.File]::Move($Temporary,$Target)}
}
function Copy-Template([string]$Name) {
    $source=Join-Path $PSScriptRoot $Name
    $target=Join-Path $ocr $Name
    Check-Path $source $false
    if(Test-Path -LiteralPath $target){
        Check-Path $target $false
        if((Get-FileHash -LiteralPath $source).Hash -eq (Get-FileHash -LiteralPath $target).Hash){return}
    }
    $temp=Join-Path $ocr ('.template-'+[guid]::NewGuid().ToString('N'))
    try{
        [IO.File]::Copy($source,$temp,$false)
        Install-File $temp $target
    }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}}
}
function Copy-CheckedTree([string]$Source,[string]$Destination) {
    Check-Path $Source $true
    Ensure-Directory $Destination
    foreach($item in Get-ChildItem -LiteralPath $Source -Force){
        $next=Join-Path $Destination $item.Name
        if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked Python dependency cannot be installed.'}
        if($item.PSIsContainer){Copy-CheckedTree $item.FullName $next}
        else{Check-Path $item.FullName $false;[IO.File]::Copy($item.FullName,$next,$false)}
    }
}
Check-Path $root $true
Check-Path $PSScriptRoot $true
if($RefreshOnly -and !(Test-Path -LiteralPath $ocr)){return}
Ensure-Directory $localAi
Ensure-Directory $tools
Ensure-Directory $ocr

# Existing installations, including moved legacy ones, always receive the
# corrected worker path checks. Preserve all runtime data and optional models.
Copy-Template 'ocr_worker.py'
Copy-Template 'windows_ocr.ps1'
if(Test-Path -LiteralPath (Join-Path $ocr 'pp_ocr_worker.py')){Copy-Template 'pp_ocr_worker.py'}
if($RefreshOnly){return}

# Set up a small dedicated CPU environment without copying torch, ComfyUI or
# model weights. Existing working OCR Python installations are never replaced.
if(!(Test-Path -LiteralPath $runtime)){
    $source=Join-Path $tools 'ComfyUI_windows_portable\python_embeded'
    Check-Path (Split-Path -Parent $source) $true
    Check-Path $source $true
    Check-Path (Join-Path $source 'Lib') $true
    $site=Join-Path $source 'Lib\site-packages'
    Check-Path $site $true
    Check-Path (Join-Path $site 'PIL') $true
    $pth=@(Get-ChildItem -LiteralPath $source -File -Filter 'python*._pth' | Where-Object {$_.Name -match '^python[0-9]+\._pth$'})
    if($pth.Count -ne 1){throw 'A supported embedded Python runtime is required for OCR.'}
    $name=[IO.Path]::GetFileNameWithoutExtension($pth[0].Name)
    $stage=Join-Path $ocr ('.python-stage-'+[guid]::NewGuid().ToString('N'))
    Ensure-Directory $stage
    try{
        foreach($item in Get-ChildItem -LiteralPath $source -File){
            if($item.Name -match '^(python(?:w|[0-9]+)?\.(?:exe|dll|zip|cat)|.+\.pyd|lib(?:crypto|ffi|ssl).+\.dll|(?:sqlite3|vcruntime[0-9_]+)\.dll|LICENSE\.txt)$'){
                Check-Path $item.FullName $false
                [IO.File]::Copy($item.FullName,(Join-Path $stage $item.Name),$false)
            }
        }
        foreach($required in @('python.exe',($name+'.dll'),($name+'.zip'))){Check-Path (Join-Path $stage $required) $false}
        $targetSite=Join-Path $stage 'Lib\site-packages'
        Ensure-Directory (Join-Path $stage 'Lib')
        Ensure-Directory $targetSite
        foreach($package in Get-ChildItem -LiteralPath $site -Directory | Where-Object {$_.Name -match '^(PIL|pillow\.libs|pillow-[0-9].*\.dist-info)$'}){
            Copy-CheckedTree $package.FullName (Join-Path $targetSite $package.Name)
        }
        [IO.File]::WriteAllText((Join-Path $stage $pth[0].Name),($name+".zip`r`n.`r`nLib\site-packages`r`nimport site`r`n"),[Text.UTF8Encoding]::new($false))
        & (Join-Path $stage 'python.exe') -I -c 'from PIL import Image; print(Image.__version__)'
        if($LASTEXITCODE -ne 0){throw 'Independent Python OCR environment failed its import check.'}
        if(Test-Path -LiteralPath $runtime){throw 'OCR runtime appeared during setup.'}
        Move-Item -LiteralPath $stage -Destination $runtime
    }finally{
        if(Test-Path -LiteralPath $stage){
            Check-Path $stage $true
            if((Split-Path -Parent $stage) -ine $ocr -or (Split-Path -Leaf $stage) -notmatch '^\.python-stage-[0-9a-f]{32}$'){throw 'Unexpected OCR staging location.'}
            Remove-Item -LiteralPath $stage -Recurse -Force
        }
    }
}
Check-Path $runtime $true
$python=Join-Path $runtime 'python.exe'
Check-Path $python $false
$selftest=Join-Path $ocr 'selftest'
Ensure-Directory $selftest
$fixture=Join-Path $selftest ('install-'+[guid]::NewGuid().ToString('N')+'.png')
try{
    # ASCII synthetic fixture, no personal data. WinRT worker itself verifies
    # both Russian and English recognizers are installed.
    & $python -I -c 'from PIL import Image,ImageDraw,ImageFont;import sys;im=Image.new("RGB",(960,130),"white");d=ImageDraw.Draw(im);d.text((24,35),"STUDIO TEST 4729",font=ImageFont.truetype("arial.ttf",32),fill="black");im.save(sys.argv[1])' $fixture
    if($LASTEXITCODE -ne 0){throw 'OCR self-test fixture failed.'}
    Check-Path $fixture $false
    $result=(& $python -I (Join-Path $ocr 'ocr_worker.py') --file $fixture)
    if($LASTEXITCODE -ne 0 -or ($result|ConvertFrom-Json).text.Trim() -ne 'STUDIO TEST 4729'){throw 'Offline OCR self-test did not recognize the synthetic text.'}
    $ready=Join-Path $ocr 'ready.json'
    if(Test-Path -LiteralPath $ready){Check-Path $ready $false}
    $temp=Join-Path $ocr ('.ready-'+[guid]::NewGuid().ToString('N'))
    try{
        [IO.File]::WriteAllText($temp,(@{engine='windows-ocr';languages=@('ru','en-US');verified=$true;test='synthetic English recognition';verifiedUtc=[DateTime]::UtcNow.ToString('o');worker='ocr_worker.py'}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
        Install-File $temp $ready
    }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}}
    Write-Host 'Offline OCR ready (Windows recognizers, local CPU).'
}finally{if(Test-Path -LiteralPath $fixture){Remove-Item -LiteralPath $fixture}}