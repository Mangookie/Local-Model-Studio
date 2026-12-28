# Run in PowerShell 7. Only aggregate status and explicitly created synthetic jobs/files.
param([switch]$VerifyArchiveRestart)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$evidence=Join-Path $root 'data\qa\STUDIO-AUDIT-EVIDENCE-20261224'
if(!(Test-Path -LiteralPath $evidence)){New-Item -ItemType Directory -Force -Path $evidence|Out-Null}
# Preserve the original audit evidence on subsequent runs.
if(!(Test-Path -LiteralPath $evidence)){New-Item -ItemType Directory -Path $evidence|Out-Null}
$evidenceInfo=Get-Item -LiteralPath $evidence;if(!$evidenceInfo.PSIsContainer-or ($evidenceInfo.Attributes-band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe evidence directory'}
if((Test-Path -LiteralPath (Join-Path $evidence 'iteration5-final-live-owned-ids.json'))-or (Test-Path -LiteralPath (Join-Path $evidence 'iteration5-final-live-smoke.json'))){
 $evidence=Join-Path $evidence ('live-repeat-'+[DateTimeOffset]::Now.ToString('yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8));New-Item -ItemType Directory -Path $evidence|Out-Null
}
$base='http://127.0.0.1:8787'
$key=[IO.File]::ReadAllText((Join-Path $root 'data\access-token.txt')).Trim();$headers=@{Authorization='Bearer '+$key}
$owned=@();$start=[DateTimeOffset]::Now
function Empty-Queue {
 $s=Invoke-RestMethod "$base/v1/system/status" -Headers $headers -TimeoutSec 6
 if($s.running-or $s.queue-ne 0){throw 'Queue not empty; leave other tasks untouched.'}
 return $s
}
function Post($path,$value){return Invoke-RestMethod "$base$path" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ($value|ConvertTo-Json -Depth 8 -Compress) -TimeoutSec 12}
function Start-Own($path,$payload){
 $j=Post $path $payload
 if($j.id-notmatch '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$'){throw 'Invalid own test job ID'}
 $script:owned+=@($j.id);$script:owned|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $evidence 'iteration5-final-live-owned-ids.json') -Encoding utf8
 Write-Host "Own test job $($j.id)";return $j
}
function Wait-Own($j,[int]$seconds=60){
 if($script:owned-notcontains $j.id){throw 'Not a known own ID'}
 $deadline=[DateTimeOffset]::Now.AddSeconds($seconds)
 while($j.state-notin @('done','error','cancelled')-and [DateTimeOffset]::Now-lt $deadline){
  Start-Sleep -Milliseconds 250;$j=Invoke-RestMethod "$base/v1/jobs/$($j.id)" -Headers $headers -TimeoutSec 6
 }
 if($j.state-notin @('done','error','cancelled')){throw "Owned test $($j.id) did not finish in time"};return $j
}
function Remove-Own($j,$scope){
 if($script:owned-notcontains $j.id-or $j.state-notin @('done','error','cancelled')){throw 'Own terminal job required'}
 $r=Post '/v1/jobs/history/delete' @{ids=@($j.id);scope=$scope;deleteOutputs=$false}
 if($r.removed-notcontains $j.id){throw 'Own job cleanup failed'}
}
function EngineListeners {return @(Get-NetTCPConnection -State Listen -LocalPort 11434,8188 -ErrorAction SilentlyContinue).Count}
function Evidence($file,$value){$value|ConvertTo-Json -Depth 20|Set-Content -LiteralPath (Join-Path $evidence $file) -Encoding utf8}
$null=Empty-Queue
try{
 $j=Start-Own '/v1/agent/jobs' @{model='qwen4:35b-a3b';prompt='Синтетический тест ограничения памяти Studio. Ответь кратко.';webEnabled=$false;safeMode=$true;max_tokens=64;historyScope='workspace';clientRequestId=[guid]::NewGuid().ToString()}
 $j=Wait-Own $j 25;Evidence 'iteration5-real-resource-refusal.json' $j
 if($j.state-ne 'error'-or $j.error-notmatch 'ОЗУ|памят|ресурс' -or (EngineListeners)-ne 0){throw 'Resource refusal did not behave as expected'}
 $resource=@{id=$j.id;state=$j.state;error=$j.error;totalMs=$j.metrics.totalMs;engineListeners=0};Remove-Own $j 'agent';$null=Empty-Queue
 $j=Start-Own '/v1/agent/jobs' @{model='qwen3.5:0.8b';prompt='Напиши длинный нумерованный список из 100 нейтральных названий CSS-классов для учебного демонстрационного сайта, по одному в строке.';webEnabled=$false;safeMode=$true;max_tokens=768;historyScope='workspace';clientRequestId=[guid]::NewGuid().ToString()}
 Start-Sleep -Seconds 2;$j=Invoke-RestMethod "$base/v1/jobs/$($j.id)" -Headers $headers -TimeoutSec 6
 if($j.state-notin @('queued','running')){throw 'Own cancellation fixture finished before cancellation'}
 $before=$j.state;$sw=[Diagnostics.Stopwatch]::StartNew();$j=Invoke-RestMethod "$base/v1/jobs/$($j.id)" -Method Delete -Headers $headers -TimeoutSec 8
 $j=Wait-Own $j 60;$sw.Stop();Evidence 'iteration5-real-cancellation.json' $j
 if($j.state-ne 'cancelled'){throw 'Own job cancellation was not confirmed'}
 $null=Empty-Queue;if((EngineListeners)-ne 0){throw 'Text/media engine remained listening after own cancellation'}
 $cancel=@{id=$j.id;before=$before;terminal=$j.state;cancelWallMs=[math]::Round($sw.Elapsed.TotalMilliseconds,1);engineListeners=0};Remove-Own $j 'agent'
 $prompt='Построй интерактивный график y=a*x^2+b с параметрами a от -2 до 2 и b от -3 до 3. Коротко объясни, что меняется при изменении a и b.'
 $payload=@{mode='quick';priority='balanced';prompt=$prompt;safeMode=$true;planOnly=$false;historyScope='workspace';clientRequestId=[guid]::NewGuid().ToString()}
 $j=Start-Own '/v1/workflow/jobs' $payload;$j=Wait-Own $j 15
 if($j.state-ne 'done'-or $j.result.planSource-ne 'calculator'-or $j.model-ne 'local-exact-calculator'-or $null-ne $j.metrics.usage-or (EngineListeners)-ne 0){throw 'Post-cancel exact graph failed'}
 Evidence 'iteration5-final-exact-archive-before.json' $j
 $exact=@{id=$j.id;model=$j.model;totalMs=$j.metrics.totalMs;planSource=$j.result.planSource;engineListeners=0}
 $name='studio-audit-'+[guid]::NewGuid().ToString('N')+'.md'
 $text='Синтетический тест сохранения видимого ответа Studio.'+[char]10+[char]10+'Формула: x² + 2.'+[char]10
 $name|Set-Content -LiteralPath (Join-Path $evidence 'iteration5-final-live-export-name.txt') -Encoding utf8
 $saved=Post '/v1/exchange/save-result' @{name=$name;text=$text};if($saved.name-ne $name){throw 'Export target mismatch'}
 $dir=Join-Path $root 'Files To(or)Frow Local Model\From Local Model'
 $target=Join-Path $dir $name;$actual=(Resolve-Path -LiteralPath $target).Path;$info=Get-Item -LiteralPath $target
 if($actual-ne $target-or $info.PSIsContainer-or ($info.Attributes-band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected own output path'}
 $expected=[Text.UTF8Encoding]::new($false).GetBytes($text);$actualBytes=[IO.File]::ReadAllBytes($actual)
 if([Convert]::ToBase64String($expected)-ne [Convert]::ToBase64String($actualBytes)){throw 'Exact UTF-8 bytes mismatch'}
 $hash=(Get-FileHash -LiteralPath $actual -Algorithm SHA256).Hash
 $conflict=Invoke-WebRequest -UseBasicParsing "$base/v1/exchange/save-result" -Method Post -Headers $headers -ContentType 'application/json' -Body (@{name=$name;text='Different synthetic text'}|ConvertTo-Json -Compress) -SkipHttpErrorCheck -TimeoutSec 6
 if($conflict.StatusCode-ne 409-or (Get-FileHash -LiteralPath $actual -Algorithm SHA256).Hash-ne $hash){throw 'No-overwrite guard failed'}
 $download=Join-Path $evidence 'iteration5-real-export.md'
 Invoke-WebRequest -UseBasicParsing "$base/v1/exchange/download?folder=output&name=$([Uri]::EscapeDataString($name))" -Headers $headers -OutFile $download -TimeoutSec 10
 if((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash-ne $hash){throw 'Download bytes mismatch'}
 $info=Get-Item -LiteralPath $target
 if((Resolve-Path -LiteralPath $target).Path-ne $target-or ($info.Attributes-band [IO.FileAttributes]::ReparsePoint)-or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash-ne $hash){throw 'Own cleanup verification failed'}
 Remove-Item -LiteralPath $target -Force
 if(Test-Path -LiteralPath $target){throw 'Own export cleanup failed'}
 $export=@{bytes=$expected.Length;sha256=$hash;conflict=409;exactDownload=$true;ownRemoved=$true}
 if($VerifyArchiveRestart){
  $null=Empty-Queue
  & (Join-Path $root 'launcher\Manage-LocalAI.ps1') -Action Stop
  & (Join-Path $root 'scripts\runtime\Start-LocalAI.ps1')
  $ready=$false;for($i=0;$i-lt 30;$i++){try{if((Invoke-WebRequest -UseBasicParsing "$base/healthz" -TimeoutSec 3).StatusCode-eq 200){$ready=$true;break}}catch{};Start-Sleep -Seconds 1};if(!$ready){throw 'Local health after restart failed'}
  $archived=Invoke-RestMethod "$base/v1/jobs/$($j.id)" -Headers $headers -TimeoutSec 6
  if(!$archived.archived-or $archived.state-ne 'done'-or $archived.result.text-ne $j.result.text-or $archived.model-ne 'local-exact-calculator'){throw 'Exact archive restore failed'}
  $duplicate=Post '/v1/workflow/jobs' $payload
  if($duplicate.id-ne $j.id-or $duplicate.state-ne 'done'-or (EngineListeners)-ne 0){throw 'Idempotent archive retry launched a new task'}
  $exact.archived=$true;$exact.idempotent=$true;Evidence 'iteration5-final-exact-archive-after.json' $archived
 }
 Remove-Own $j 'workflow';$null=Empty-Queue
 $unauth=Invoke-WebRequest -UseBasicParsing "$base/v1/models" -SkipHttpErrorCheck -TimeoutSec 6
 $bad=Invoke-WebRequest -UseBasicParsing "$base/v1/models" -Headers @{Authorization='Bearer audit-invalid-synthetic'} -SkipHttpErrorCheck -TimeoutSec 6
 $private=$null
 if($env:LOCAL_AI_REMOTE_URL){$private=(Invoke-WebRequest -UseBasicParsing ([Uri]::new([Uri]$env:LOCAL_AI_REMOTE_URL,'/healthz')) -TimeoutSec 10).StatusCode}
 if($unauth.StatusCode-ne 401-or $bad.StatusCode-ne 401-or $unauth.Headers['Cache-Control']-notcontains 'no-store'-or ($null-ne $private -and $private-ne 200)){throw 'Live authentication or private health check failed'}
 $result=@{started=$start.ToString('o');finished=[DateTimeOffset]::Now.ToString('o');resource=$resource;cancel=$cancel;exact=$exact;export=$export;auth=@{missing=401;invalid=401;privateHealth=$private}}
 Evidence 'iteration5-final-live-smoke.json' $result;$result|ConvertTo-Json -Depth 8
}finally{$key=$null;$headers=$null}
