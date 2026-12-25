param([ValidateRange(1,20)][int]$Minutes=8,[ValidateRange(10,60)][int]$IntervalSeconds=30)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$key=[IO.File]::ReadAllText((Join-Path $root 'data\access-token.txt')).Trim();$headers=@{Authorization='Bearer '+$key}
$services=& (Join-Path $root 'launcher\Manage-LocalAI.ps1') -Action Status|ConvertFrom-Json
$studio=$services|Where-Object {$_.name -eq 'Studio' -and $_.state -eq 'owned'};if(!$studio){throw 'Studio process identity not verified'}
$studioPid=[int]$studio.pid;$start=[DateTimeOffset]::Now;$end=$start.AddMinutes($Minutes);$rows=@();$interrupted=$false;$engineAnomaly=$false
while([DateTimeOffset]::Now -lt $end){
 $sw=[Diagnostics.Stopwatch]::StartNew();$s=Invoke-RestMethod -Uri 'http://127.0.0.1:8787/v1/system/status' -Headers $headers -TimeoutSec 6;$sw.Stop()
 if($s.running -or $s.queue -gt 0){$interrupted=$true;break}
 $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 11434,8188 -ErrorAction SilentlyContinue)
 if($listeners.Count){$engineAnomaly=$true;break}
 $proc=Get-Process -Id $studioPid -ErrorAction Stop
 $lat=[math]::Round($sw.Elapsed.TotalMilliseconds,1);$rows+=[pscustomobject]@{At=[DateTimeOffset]::Now.ToString('o');LatencyMs=$lat;StudioPrivateMiB=[math]::Round($proc.PrivateMemorySize64/1MB,1);StudioWorkingMiB=[math]::Round($proc.WorkingSet64/1MB,1);GPUUsedMiB=$s.gpu.used;RAMUsedGiB=[math]::Round($s.ram.used/1GB,2)}
 Start-Sleep -Seconds $IntervalSeconds
}
$sorted=@($rows.LatencyMs|Sort-Object);$p95=if($sorted.Count){$sorted[[math]::Min($sorted.Count-1,[int][math]::Ceiling(.95*$sorted.Count)-1)]}else{$null}
$out=[pscustomobject]@{Started=$start.ToString('o');Finished=[DateTimeOffset]::Now.ToString('o');Samples=$rows.Count;InterruptedByTask=$interrupted;UnexpectedEngineListener=$engineAnomaly;LatencyP95Ms=$p95;StudioPrivateStartMiB=if($rows.Count){$rows[0].StudioPrivateMiB}else{$null};StudioPrivateEndMiB=if($rows.Count){$rows[-1].StudioPrivateMiB}else{$null};Rows=$rows}
$out|ConvertTo-Json -Depth 4 -Compress
if($engineAnomaly){exit 2}