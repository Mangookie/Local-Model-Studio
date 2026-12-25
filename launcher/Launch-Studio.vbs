Option Explicit
Dim shell, fso, root, ps, script, command, status, code, report
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
ps = fso.BuildPath(fso.GetSpecialFolder(0), "System32\WindowsPowerShell\v1.0\powershell.exe")
script = fso.BuildPath(root, "Open-Launcher.ps1")
command = Chr(34) & ps & Chr(34) & " -NoLogo -NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File " & Chr(34) & script & Chr(34)
shell.CurrentDirectory = root
On Error Resume Next
status = shell.Run(command, 0, False)
code = Err.Number
If code <> 0 Then
    Err.Clear
    Set report = fso.OpenTextFile(fso.BuildPath(fso.GetParentFolderName(root), "logs\launcher-launch.error.log"), 8, True)
    If Err.Number = 0 Then
        report.WriteLine Now & " WScript launch error " & CStr(code)
        report.Close
    End If
End If
On Error GoTo 0
If code <> 0 Then WScript.Quit 1
