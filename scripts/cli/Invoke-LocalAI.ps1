param(
    [Parameter(Mandatory)][ValidateSet('auto','plan','chat','image','edit','upscale','speech','transcription','video','interpolate','status','models','jobs','exchange','upload','save-result','projects','project-files','project-read','knowledge','file-library','library-upload','library-category','voice-profiles')][string]$Task,
    [string]$Prompt,
    [string]$VoiceProfile,
    [ValidateSet('auto','ru','en')][string]$SpeechLanguage='auto',
    [string]$Model='qwen3.5:4b',
    [string]$InputFile,
    [string]$SharedInputName,
    [string]$ProjectId,
    [string[]]$ProjectFiles,
    [string]$ProjectPath,
    [string]$Category='auto',
    [ValidateSet('auto','chat','code','image','edit','upscale','speech','transcription','video','interpolate')][string]$Intent='auto',
    [ValidateSet('balanced','quality')][string]$Quality='balanced',
    [string]$ResultFile,
    [string]$JobId,
    [string]$ResultName,
    [switch]$Wait,
    [switch]$SaveToExchange
)
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\..')).FullName
$key=(Get-Content -LiteralPath (Join-Path $root 'data\access-token.txt') -Raw).Trim()
$headers=@{Authorization="Bearer $key"}
$base='http://127.0.0.1:8787/v1'
$exchangeRoot=Join-Path $root 'Files To(or)Frow Local Model'
$routes=@{status='/system/status';models='/models';jobs='/jobs';exchange='/exchange';projects='/projects';knowledge='/knowledge';'file-library'='/file-library';auto='/assistant/jobs';plan='/assistant/route';chat='/chat/completions';image='/images/generations';edit='/images/edits';upscale='/images/upscale';speech='/audio/speech';transcription='/audio/transcriptions';video='/video/generate';interpolate='/video/enhance'}
function Save-ExchangeResult([string]$File,[string]$Id,[string]$Name){
    if(-not $File -and -not $Id){throw 'ResultFile or JobId is required'}
    $payload=@{}
    if($File){$payload.file=$File}else{$payload.jobId=$Id}
    if($Name){$payload.name=$Name}
    $result=Invoke-RestMethod "$base/exchange/save-result" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ($payload|ConvertTo-Json -Compress)
    if($result.name){$result | Add-Member -NotePropertyName localPath -NotePropertyValue (Join-Path (Join-Path $exchangeRoot 'From Local Model') $result.name) -Force}
    return $result
}
if($Task -in @('status','models','jobs','exchange','projects','knowledge','file-library')){
    Invoke-RestMethod ($base+$routes[$Task]) -Headers $headers | ConvertTo-Json -Depth 10
    return
}
if($Task -in @('project-files','project-read')){
    if(-not $ProjectId){throw 'ProjectId is required'}
    $id=[Uri]::EscapeDataString($ProjectId)
    $route="$base/projects/files?project=$id"
    if($Task -eq 'project-read'){
        if(-not $ProjectPath){throw 'ProjectPath is required; choose a specific file from project-files'}
        $route="$base/projects/read?project=$id&path=$([Uri]::EscapeDataString($ProjectPath))"
    }
    Invoke-RestMethod $route -Headers $headers | ConvertTo-Json -Depth 10
    return
}
if($Task -eq 'library-category'){
    if(-not $Category -or $Category -eq 'auto'){throw 'Choose an explicit category name'}
    Invoke-RestMethod "$base/file-library/category" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body (@{name=$Category}|ConvertTo-Json -Compress) | ConvertTo-Json -Depth 5
    return
}
if($Task -eq 'library-upload'){
    if(-not $InputFile -or $SharedInputName){throw 'An explicit InputFile is required for library-upload'}
    $item=Get-Item -LiteralPath $InputFile
    if($item.PSIsContainer -or $item.Length -gt 100MB){throw 'Upload must be one file at most 100 MB'}
    $encoded=[Uri]::EscapeDataString($item.Name)
    $categoryValue=[Uri]::EscapeDataString([string]$Category)
    $result=Invoke-RestMethod "$base/file-library/upload?category=$categoryValue&name=$encoded" -Method Post -Headers $headers -ContentType 'application/octet-stream' -InFile $item.FullName
    if($result.name){
        $library=Join-Path $exchangeRoot 'Files'
        if($result.category){$library=Join-Path $library $result.category}
        $result | Add-Member -NotePropertyName localPath -NotePropertyValue (Join-Path $library $result.name) -Force
    }
    $result|ConvertTo-Json -Depth 5
    return
}
if($Task -eq 'upload'){
    if(-not $InputFile -or $SharedInputName){throw 'An explicit InputFile is required for upload'}
    $item=Get-Item -LiteralPath $InputFile
    if($item.PSIsContainer -or $item.Length -gt 100MB){throw 'Upload must be one file at most 100 MB'}
    $encoded=[Uri]::EscapeDataString($item.Name)
    $result=Invoke-RestMethod "$base/exchange/upload?name=$encoded" -Method Post -Headers $headers -ContentType 'application/octet-stream' -InFile $item.FullName
    if($result.name){$result | Add-Member -NotePropertyName localPath -NotePropertyValue (Join-Path (Join-Path $exchangeRoot 'To Local Model') $result.name) -Force}
    $result|ConvertTo-Json -Depth 5
    return
}
if($Task -eq 'voice-profiles'){
    $voices=Invoke-RestMethod "$base/personas/voices" -Headers $headers
    [pscustomobject]@{available=$voices.customAvailable;status=$voices.customStatus;voices=@($voices.custom)} | ConvertTo-Json -Depth 6
    return
}
if($Task -eq 'save-result'){
    Save-ExchangeResult $ResultFile $JobId $ResultName | ConvertTo-Json -Depth 5
    return
}
if($SaveToExchange -and (-not $Wait -or $Task -eq 'plan')){throw 'SaveToExchange requires Wait on a generation task'}
if($InputFile -and $SharedInputName){throw 'Choose either InputFile or SharedInputName, not both'}
if ($Task -in @('chat','image','edit','speech','video') -and -not $Prompt) { throw 'Prompt is required' }
$body=@{model=$Model;prompt=$Prompt;async=$true}
if($VoiceProfile){
    if($Task -ne 'speech'){throw 'VoiceProfile applies only to speech'}
    $catalog=Invoke-RestMethod "$base/personas/voices" -Headers $headers
    $matching=@($catalog.custom | Where-Object {$_.id -ceq $VoiceProfile -or $_.name -ceq $VoiceProfile})
    if($matching.Count -ne 1 -or $matching[0].available -ne $true){throw 'Custom voice unavailable; run Task voice-profiles'}
    $body.model='chatterbox-onnx';$body.speechEngine='custom';$body.voice=$matching[0].id;$body.language=$SpeechLanguage;$body.historyScope='chat';$body.safeMode=$true
}
if($ProjectId){
    if($Task -notin @('auto','plan','chat') -or ($Task -in @('auto','plan') -and $Intent -notin @('auto','chat','code'))){throw 'Project context applies to chat/code models'}
    $body.projectId=$ProjectId
    if($ProjectFiles){$body.selectedFiles=@($ProjectFiles)}
}elseif($ProjectFiles){throw 'ProjectFiles requires ProjectId'}
if($Task -in @('auto','plan')){$body.task=if($ProjectId -and $Intent -eq 'auto'){'chat'}else{$Intent};$body.quality=$Quality}
if ($Task -eq 'chat') { $body.messages=@(@{role='user';content=$Prompt}) }
if ($Task -in @('image','edit','video') -and $Model -eq 'qwen3.5:4b') { $body.model='DreamShaper_8_pruned.safetensors' }
if ($InputFile -or $SharedInputName -or $Task -in @('edit','upscale','transcription','interpolate')) {
    if(-not $InputFile -and -not $SharedInputName){throw 'InputFile or SharedInputName is required'}
    if($SharedInputName){
        $metadata=Invoke-RestMethod "$base/exchange" -Headers $headers
        $matches=@($metadata.input | Where-Object {$_.name -ceq $SharedInputName})
        if($matches.Count -ne 1){throw 'Shared input not found (use exact filename from Task exchange)'}
        if([long]$matches[0].size -gt 20MB){throw 'AI input file must be at most 20 MB'}
        $name=[string]$matches[0].name
        $encoded=[Uri]::EscapeDataString($name)
        $response=Invoke-WebRequest "$base/exchange/download?folder=input&name=$encoded" -Headers $headers -UseBasicParsing
        [byte[]]$bytes=$response.RawContentStream.ToArray()
    }else{
        $item=Get-Item -LiteralPath $InputFile
        if($item.PSIsContainer -or $item.Length -gt 20MB){throw 'Input file must be at most 20 MB'}
        $name=$item.Name
        [byte[]]$bytes=[IO.File]::ReadAllBytes($item.FullName)
    }
    if($bytes.Length -gt 20MB){throw 'AI input file must be at most 20 MB'}
    $extension=[IO.Path]::GetExtension($name).TrimStart('.').ToLowerInvariant()
    if($extension -eq 'jpeg'){$extension='jpg'}
    $forChat=$Task -eq 'chat' -or ($Task -in @('auto','plan') -and $Intent -in @('chat','code'))
    if($extension -in @('txt','md','csv','json')){
        if(-not $forChat -and $Task -notin @('auto','plan')){throw 'Plain-text files are supported in text/chat tasks'}
        if($bytes.Length -gt 64KB){throw 'Plain-text AI input is limited to 64 KB; split the document'}
        $text=[Text.UTF8Encoding]::new($false,$true).GetString($bytes).TrimStart([char]0xFEFF)
        if($text.Length -gt 6000){throw 'Plain-text AI input is limited to 6000 characters because local models use small contexts; select an excerpt'}
        if($Task -in @('auto','plan') -and $Intent -eq 'auto'){$body.task='chat'}
        $body.messages=@(@{role='user';content=($Prompt+"`n`n--- INPUT FILE: "+$name+" ---`n"+$text+"`n--- END INPUT FILE ---")})
    }elseif($extension -in @('png','jpg','webp') -and $forChat){
        $body.messages=@(@{role='user';content=$Prompt;images=@([Convert]::ToBase64String($bytes))})
    }else{
        if($forChat){throw 'Chat supports plain-text or supported image attachments; select an audio/video tool for other media'}
        if($extension -notin @('png','jpg','webp','wav','mp3','m4a','ogg','flac','mp4','mov','webm')){throw 'Unsupported AI input format; upload/download still available through Files'}
        $body.extension=$extension
        $body.file='data:application/octet-stream;base64,'+[Convert]::ToBase64String($bytes)
    }
}
$job=Invoke-RestMethod ($base+$routes[$Task]) -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ($body | ConvertTo-Json -Depth 8 -Compress)
if ($Wait -and $Task -ne 'plan') {
    while ($job.state -in @('queued','running','cancelling')) {
        Start-Sleep -Seconds 2
        $job=Invoke-RestMethod "$base/jobs/$($job.id)" -Headers $headers
    }
}
if($job.result.file){$job.result | Add-Member -NotePropertyName localPath -NotePropertyValue (Join-Path $root ('data\outputs\'+$job.result.file)) -Force}
if($SaveToExchange -and $job.state -eq 'done'){
    $saved=Save-ExchangeResult $job.result.file $job.id $ResultName
    $job.result | Add-Member -NotePropertyName exchange -NotePropertyValue $saved -Force
}
$job | ConvertTo-Json -Depth 10