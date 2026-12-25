param(
    [ValidateSet('list','terminate')][string]$Action='list',
    [int]$TargetPid=0,
    [string]$Started='',
    [int]$ServerPid=0
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$root=(Split-Path -Parent $PSScriptRoot).ToLowerInvariant()
$identity=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$session=(Get-Process -Id $PID).SessionId
$protectedNames=@('system','idle','registry','memory compression','csrss','wininit','winlogon','lsass','services','smss','svchost','fontdrvhost','dwm','explorer','sihost','taskhostw','securityhealthservice','securityhealthsystray','msmpeng','nissrv','tailscale','tailscaled','tailscale-ipn','chatgpt','codex','conhost','openconsole','startmenuexperiencehost','shellexperiencehost','searchhost','runtimebroker','audiodg','wermgr','werfault')
$safeWindowsApps=@('notepad','mspaint','calc','ping','timeout')
function Reason($process,$details){
    if($process.Id -in @($PID,$ServerPid) -or $process.SessionId -ne $session -or $process.SessionId -eq 0){return 'system/session'}
    if($protectedNames -contains $process.ProcessName.ToLowerInvariant()){return 'protected'}
    if(-not $details -or -not $details.ExecutablePath){return 'unavailable'}
    $file=$details.ExecutablePath.ToLowerInvariant()
    if($file.StartsWith($root+'\') -or $file.Contains('\.codex\') -or $file.Contains('\openai\') -or $file.Contains('\tailscale\')){return 'protected'}
    if($details.CommandLine -and ($details.CommandLine.ToLowerInvariant().Contains($root) -or $details.CommandLine.ToLowerInvariant().Contains('\.codex\'))){return 'protected'}
    $windows=$env:WINDIR.ToLowerInvariant()+'\'
    if($file.StartsWith($windows) -and $safeWindowsApps -notcontains $process.ProcessName.ToLowerInvariant()){return 'system'}
    return ''
}
function StartMarker($process){
    try {return [string]$process.StartTime.ToUniversalTime().Ticks}catch{return ''}
}
if($Action -eq 'list'){
    $details=@{}
    Get-CimInstance Win32_Process | ForEach-Object {$details[[int]$_.ProcessId]=$_}
    $items=@(Get-Process | ForEach-Object {
        $p=$_
        $reason=Reason $p $details[$p.Id]
        $marker=StartMarker $p
        if(-not $marker){$reason='unavailable'}
        [pscustomobject]@{
            pid=$p.Id;name=$p.ProcessName;started=$marker;memory=[long]$p.WorkingSet64
            cpuSeconds=if($null -ne $p.CPU){[double]$p.CPU}else{0}
            threads=$p.Threads.Count;session=$p.SessionId
            allowed=($reason -eq '');reason=$reason
        }
    } | Sort-Object memory -Descending)
    [pscustomobject]@{processes=$items;logicalCores=[Environment]::ProcessorCount;time=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()} | ConvertTo-Json -Depth 4 -Compress
    exit
}
if($TargetPid -le 0 -or $Started -notmatch '^\d{10,20}$'){throw 'Invalid target identity'}
$p=Get-Process -Id $TargetPid -ErrorAction Stop
if((StartMarker $p) -ne $Started){throw 'PROCESS_CHANGED'}
$details=Get-CimInstance Win32_Process -Filter "ProcessId=$TargetPid"
if(Reason $p $details){throw 'PROCESS_PROTECTED'}
$owner=Invoke-CimMethod -InputObject $details -MethodName GetOwner
if($owner.ReturnValue -ne 0 -or ("$($owner.Domain)\$($owner.User)") -ine $identity){throw 'PROCESS_NOT_OWNED'}
# Use the open process object and verify its creation time once more before the action.
$null=$p.Handle
if((StartMarker $p) -ne $Started){throw 'PROCESS_CHANGED'}
$name=$p.ProcessName
Stop-Process -InputObject $p -Force -ErrorAction Stop
[pscustomobject]@{pid=$TargetPid;name=$name;terminated=$true}|ConvertTo-Json -Compress
