param([Parameter(Mandatory=$true)][DateTimeOffset]$Until,[ValidateRange(30,300)][int]$IntervalSeconds=60,[switch]$Resume)
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$evidence=Join-Path $root 'data\qa\STUDIO-AUDIT-EVIDENCE-20261224'
if(!(Test-Path -LiteralPath $evidence)){New-Item -ItemType Directory -Force -Path $evidence|Out-Null}
$output=Join-Path $evidence 'session-soak-v2.ndjson'
$stop=Join-Path $evidence 'session-soak-v2.stop'
# This background probe is deliberately limited to the application's aggregate endpoint.
# It never opens job history, chats, documents, project records or online providers.
if((Test-Path -LiteralPath $output) -and -not $Resume){throw 'Existing audit session log will not be overwritten'}
$mode=if($Resume){[IO.FileMode]::Append}else{[IO.FileMode]::CreateNew}
$stream=[IO.File]::Open($output,$mode,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite)
$writer=[IO.StreamWriter]::new($stream,[Text.UTF8Encoding]::new($false));$writer.AutoFlush=$true
function Write-Row($row){$writer.WriteLine(($row|ConvertTo-Json -Compress -Depth 3))}
try{
 Write-Row @{type='start';at=[DateTimeOffset]::Now.ToString('o');until=$Until.ToString('o');intervalSeconds=$IntervalSeconds;pid=$PID}
 while([DateTimeOffset]::Now -lt $Until -and -not (Test-Path -LiteralPath $stop)){
  $at=[DateTimeOffset]::Now;$sw=[Diagnostics.Stopwatch]::StartNew();$ok=$false;$status=0;$data=$null
  try{
   $key=[IO.File]::ReadAllText((Join-Path $root 'data\access-token.txt')).Trim()
   $response=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8787/v1/system/status' -Headers @{Authorization='Bearer '+$key} -TimeoutSec 6
   $status=[int]$response.StatusCode;$data=$response.Content|ConvertFrom-Json;$ok=$status -eq 200
  }catch{if($_.Exception.Response){$status=[int]$_.Exception.Response.StatusCode}}
  $sw.Stop();$key=$null
  Write-Row @{type='sample';at=$at.ToString('o');ok=$ok;http=$status;latencyMs=[math]::Round($sw.Elapsed.TotalMilliseconds,1);queue=if($ok){$data.queue}else{$null};running=if($ok){$data.running}else{$null};studioUptime=if($ok){$data.uptime}else{$null};gpuUsedMiB=if($ok){$data.gpu.used}else{$null};ramUsedGiB=if($ok){[math]::Round($data.ram.used/1GB,2)}else{$null}}
  $rem=[math]::Ceiling(($Until-[DateTimeOffset]::Now).TotalSeconds);if($rem -gt 0){Start-Sleep -Seconds ([math]::Min($IntervalSeconds,$rem))}
 }
 Write-Row @{type='end';at=[DateTimeOffset]::Now.ToString('o');stopped=(Test-Path -LiteralPath $stop)}
}finally{$writer.Dispose()}