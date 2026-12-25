# Offline Windows spelling API; no draft storage, no writes to user dictionaries.
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -Path (Join-Path $PSScriptRoot 'spellcheck-worker.cs')
$session=[StudioLocalSpellcheck.Session]::new()
try {
 while($null -ne ($line=[Console]::ReadLine())){
  $requestId=0
  try {
   if($line.Length -gt 96000){throw 'Too large'}
   $request=ConvertFrom-Json -InputObject $line
   $requestId=[int]$request.id
   if($requestId -lt 1 -or @($request.tokens).Count -gt 220){throw 'Invalid request'}
   $hits=[Collections.Generic.List[object]]::new()
   foreach($token in @($request.tokens)){
    if($token.lang -notin @('ru','en') -or $token.word -isnot [string] -or $token.word.Length -gt 80 -or [int]$token.id -lt 0){throw 'Invalid token'}
    $suggestions=$session.Check([string]$token.lang,[string]$token.word)
    if($null -ne $suggestions){$hits.Add(@{id=[int]$token.id;suggestions=@($suggestions)})}
   }
   [Console]::WriteLine((@{id=$requestId;hits=@($hits.ToArray());languages=@($session.Languages())} | ConvertTo-Json -Depth 5 -Compress))
  } catch {
   [Console]::WriteLine((@{id=$requestId;error='spellcheck-unavailable'} | ConvertTo-Json -Compress))
  } finally {$line=$null;$request=$null;$token=$null;$suggestions=$null;$hits=$null}
 }
}finally{$session.Dispose()}
