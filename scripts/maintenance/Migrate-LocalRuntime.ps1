# Move an older installation into local-ai on the same volume, without downloading or copying weights.
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$destination=Join-Path $root 'local-ai'
$mapping=[ordered]@{models='models';tools='tools';'install-cache'='install-cache';downloads='install-cache'}
$pending=@()
foreach($name in $mapping.Keys){
    $source=Join-Path $root $name
    if(Test-Path -LiteralPath $source){$pending+=@([pscustomobject]@{From=$source;To=(Join-Path $destination $mapping[$name]);Name=$name})}
}
function Refresh-OcrTemplates {
    $ocrPath=Join-Path $destination 'tools\ocr'
    if(Test-Path -LiteralPath $ocrPath -PathType Container){
        $installer=Join-Path $root 'app\install-ocr.ps1'
        if(Test-Path -LiteralPath $installer -PathType Leaf){& $installer -RefreshOnly}
    }
}
if(!$pending.Count){Refresh-OcrTemplates;return}
function Check-Directory([string]$path){
    $item=Get-Item -LiteralPath $path -Force
    if(!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Resolve-Path -LiteralPath $path).Path -ine $path){throw 'Unsafe runtime directory.'}
}
Check-Directory $root
if(Test-Path -LiteralPath $destination){Check-Directory $destination}
if(@($pending|Group-Object To|Where-Object {$_.Count -gt 1}).Count){throw 'Two legacy cache directories point to the same destination. No data was moved.'}
foreach($entry in $pending){
    Check-Directory $entry.From
    if(!$entry.To.StartsWith($destination+'\',[StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $entry.To)){throw 'Runtime directory conflict. No existing files will be overwritten.'}
}
# Do not move an engine while a process from the old installation is running,
# or when Studio is still serving requests. Ignore unrelated installations.
$oldTools=Join-Path $root 'tools'
$server=Join-Path $root 'app\server.mjs'
$running=@(Get-CimInstance Win32_Process | Where-Object {
    $_.ProcessId -ne $PID -and (
        ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($oldTools+'\',[StringComparison]::OrdinalIgnoreCase)) -or
        ($_.Name -ieq 'node.exe' -and $_.CommandLine -and $_.CommandLine.IndexOf($server,[StringComparison]::OrdinalIgnoreCase) -ge 0)
    )
})
if($running.Count){throw 'Stop Studio and its local AI engines before migrating their installation.'}
# A metadata-only tree tally rejects reparse points without following them.
function Measure-Tree([string]$base){
    [long]$files=0;[long]$bytes=0;[long]$dirs=0
    $stack=New-Object 'System.Collections.Generic.Stack[string]'
    $stack.Push($base)
    while($stack.Count){
        $cur=$stack.Pop();$dirs++
        foreach($p in [IO.Directory]::EnumerateFileSystemEntries($cur)){
            $attributes=[IO.File]::GetAttributes($p)
            if($attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Link or reparse point in local AI installation; migration refused.'}
            if($attributes -band [IO.FileAttributes]::Directory){$stack.Push($p)}
            else{$files++;$bytes+=(New-Object IO.FileInfo($p)).Length}
        }
    }
    return "$dirs/$files/$bytes"
}
foreach($entry in $pending){$entry|Add-Member -NotePropertyName Before -NotePropertyValue (Measure-Tree $entry.From)}
if(!(Test-Path -LiteralPath $destination)){New-Item -ItemType Directory -Path $destination|Out-Null}
Check-Directory $destination
$moved=@()
try{
    foreach($entry in $pending){
        Check-Directory $entry.From;Check-Directory $destination
        if(Test-Path -LiteralPath $entry.To){throw 'Destination appeared during migration.'}
        Move-Item -LiteralPath $entry.From -Destination $entry.To
        $moved+=@($entry)
        Check-Directory $entry.To
        if((Measure-Tree $entry.To) -ne $entry.Before){throw 'Runtime file count or size changed during migration.'}
        Write-Host ('Migrated '+$entry.Name+' into local-ai')
    }
}catch{
    foreach($entry in @($moved|Sort-Object Name -Descending)){
        try{Check-Directory $entry.To;Check-Directory $root;if(!(Test-Path -LiteralPath $entry.From)){Move-Item -LiteralPath $entry.To -Destination $entry.From}}catch{}
    }
    throw
}

# Refresh the OCR worker after the move, using the new physical layout.
Refresh-OcrTemplates
