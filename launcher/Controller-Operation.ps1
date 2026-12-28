# Start/Stop can spawn long-lived services. Do not pipe their output back to
# the GUI: an inherited pipe can stay open after the controller has exited.
function Start-StudioController([string]$Executable,[string]$Arguments,[string]$WorkingDirectory,[ValidateSet('Status','Start','Stop')][string]$Kind){
    $info=[Diagnostics.ProcessStartInfo]::new($Executable,$Arguments)
    $info.WorkingDirectory=$WorkingDirectory;$info.CreateNoWindow=$true;$info.UseShellExecute=$false
    $capture=($Kind -eq 'Status')
    $info.RedirectStandardOutput=$capture;$info.RedirectStandardError=$capture
    if($capture){$info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false);$info.StandardErrorEncoding=[Text.UTF8Encoding]::new($false)}
    $process=[Diagnostics.Process]::new();$process.StartInfo=$info
    try{
        if(-not $process.Start()){throw 'Could not start controller process.'}
        $null=$process.Handle
        $out=$null;$err=$null
        if($capture){$out=$process.StandardOutput.ReadToEndAsync();$err=$process.StandardError.ReadToEndAsync()}
        return @{Kind=$Kind;Process=$process;Out=$out;Err=$err;Started=[DateTime]::UtcNow}
    }catch{$process.Dispose();throw}
}
function Test-StudioControllerComplete($Operation){
    return ($Operation.Process.HasExited -and ($Operation.Kind -ne 'Status' -or ($Operation.Out.IsCompleted -and $Operation.Err.IsCompleted)))
}
function Complete-StudioController($Operation){
    if(-not (Test-StudioControllerComplete $Operation)){throw 'Controller is still running.'}
    try{
        $output=if($Operation.Kind -eq 'Status'){$Operation.Out.GetAwaiter().GetResult()}else{''}
        return @{ExitCode=$Operation.Process.ExitCode;Output=$output}
    }finally{$Operation.Process.Dispose()}
}
function Test-StudioControllerTimeout($Operation,[DateTime]$Now=[DateTime]::UtcNow){
    $seconds=if($Operation.Kind -eq 'Status'){30}else{90}
    return (($Now-$Operation.Started).TotalSeconds -ge $seconds)
}
function Stop-StudioController($Operation){
    # Only the child controller owned by this launcher, never its services or
    # any process found by a port/name. Its handle is pinned at creation.
    try{if(-not $Operation.Process.HasExited){$Operation.Process.Kill()}}finally{$Operation.Process.Dispose()}
}
