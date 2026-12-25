$ErrorActionPreference='Stop'
& (Join-Path $PSScriptRoot 'Make-Icon.ps1')
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$source=Join-Path $PSScriptRoot 'LocalAIStudio.cs'
$exe=Join-Path $PSScriptRoot 'LocalAIStudio.exe'
$icon=Join-Path $PSScriptRoot 'LocalAIStudio.ico'
if(-not (Test-Path -LiteralPath $csc)){throw 'Windows .NET Framework compiler not found.'}
& $csc /nologo /target:winexe /optimize+ /utf8output /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll "/win32icon:$icon" "/out:$exe" $source
if($LASTEXITCODE -ne 0){throw "Compiler exit code: $LASTEXITCODE"}
