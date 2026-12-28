param([ValidateSet('Status','Stop')][string]$Action='Status')
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$identity=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$session=(Get-Process -Id $PID).SessionId
$nodeCommand=Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$definitions=@(
    @{Name='Studio';Port=8787;Exe='node.exe';ExpectedPath=$nodeCommand.Source},
    @{Name='Ollama';Port=11434;Exe='ollama.exe';ExpectedPath=(Join-Path $root 'local-ai\tools\ollama\ollama.exe')},
    @{Name='ComfyUI';Port=8188;Exe='python.exe';ExpectedPath=(Join-Path $root 'local-ai\tools\ComfyUI_windows_portable\python_embeded\python.exe')}
)
function Match-Command($d,$detail) {
    if($detail.Name -ine $d.Exe -or -not $detail.ExecutablePath -or -not $detail.CommandLine){return $false}
    if(-not $d.ExpectedPath -or $detail.ExecutablePath -ine $d.ExpectedPath){return $false}
    $cmd=$detail.CommandLine
    if($d.Name -eq 'Studio'){
        $script=[regex]::Escape((Join-Path $root 'app\server.mjs'))
        return $cmd -match ('^\s*(?:"[^"]+"|\S+)\s+(?:"'+$script+'"|'+$script+')\s*$')
    }
    if($d.Name -eq 'Ollama'){return $cmd -match '^\s*(?:"[^"]+"|\S+)\s+serve\s*$'}
    return ($cmd -match '^\s*(?:"[^"]+"|\S+)\s+-s\s+(?:"?\.\.\\\.\.\\\.\.\\app\\comfy_bootstrap\.py"?)\s+' -and $cmd -match '(^|\s)--listen\s+127\.0\.0\.1(\s|$)' -and $cmd -match '(^|\s)--port\s+8188(\s|$)')
}
function Find-Service($d){
    $listeners=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq $d.Port)
    if(-not $listeners.Count){return [pscustomobject]@{name=$d.Name;port=$d.Port;state='offline';pid=0;started=''}}
    $ids=@($listeners.OwningProcess | Sort-Object -Unique)
    if($ids.Count -ne 1 -or $listeners.Where({$_.LocalAddress -ne '127.0.0.1'}).Count){return [pscustomobject]@{name=$d.Name;port=$d.Port;state='foreign';pid=0;started=''}}
    $procId=[int]$ids[0]
    try {
        $p=Get-Process -Id $procId -ErrorAction Stop
        $c=Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction Stop
        if($p.SessionId -ne $session -or $p.SessionId -eq 0 -or -not (Match-Command $d $c)){throw 'Identity mismatch'}
        $owner=Invoke-CimMethod -InputObject $c -MethodName GetOwner -ErrorAction Stop
        if($owner.ReturnValue -ne 0 -or "$($owner.Domain)\$($owner.User)" -ine $identity){throw 'Owner mismatch'}
        return [pscustomobject]@{name=$d.Name;port=$d.Port;state='owned';pid=$procId;started=[string]$p.StartTime.ToUniversalTime().Ticks}
    } catch {return [pscustomobject]@{name=$d.Name;port=$d.Port;state='foreign';pid=$procId;started=''}}
}
$rows=@($definitions | ForEach-Object {Find-Service $_})
if($Action -eq 'Status'){$rows | ConvertTo-Json -Compress; exit}
if($rows.Where({$_.state -eq 'foreign'}).Count){throw 'A port is occupied by a process that could not be verified. No process was stopped.'}
# Verify and pin handles before any stop; never target a process by name alone.
$handles=@()
try{
    for($i=0;$i -lt $definitions.Count;$i++){
        $original=$rows[$i]
        if($original.state -ne 'owned'){continue}
        $p=Get-Process -Id $original.pid -ErrorAction Stop
        $null=$p.Handle
        $current=Find-Service $definitions[$i]
        if($current.state -ne 'owned' -or $current.pid -ne $original.pid -or $current.started -ne $original.started -or [string]$p.StartTime.ToUniversalTime().Ticks -ne $original.started){$p.Dispose();throw 'Process changed during validation. No process was stopped.'}
        $handles+=@([pscustomobject]@{Process=$p;Name=$original.name;Started=$original.started})
    }
    foreach($h in $handles){
        if(-not $h.Process.HasExited){
            if([string]$h.Process.StartTime.ToUniversalTime().Ticks -ne $h.Started){throw 'Process changed'}
            $h.Process.Kill()
            if(-not $h.Process.WaitForExit(5000)){throw "Timeout stopping $($h.Name)"}
        }
        Write-Output "Stopped $($h.Name)"
    }
} finally {foreach($h in $handles){$h.Process.Dispose()}}
$after=@($definitions|ForEach-Object {Find-Service $_})
if($after.Where({$_.state -ne 'offline'}).Count){throw 'Some service ports are still in use; no additional processes were stopped.'}
Write-Output 'All verified Local AI listeners stopped.'
