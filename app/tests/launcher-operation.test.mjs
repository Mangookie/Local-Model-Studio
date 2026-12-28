import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const powershell = path.join(process.env.WINDIR || 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
const quote = s => `'${s.replaceAll("'", "''")}'`;
const encode = s => Buffer.from(s, 'utf16le').toString('base64');

test('Windows launcher controller completes without waiting for spawned services and bounds hung checks', {skip: process.platform !== 'win32', timeout: 20000}, () => {
  const script = `
$ErrorActionPreference='Stop'
. ${quote(path.join(root, 'launcher/Controller-Operation.ps1'))}
$ps=${quote(powershell)}
$root=${quote(root)}
function ChildArgs([string]$code){'-NoProfile -NonInteractive -EncodedCommand '+[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))}
function Wait-Complete($op){$until=[DateTime]::UtcNow.AddSeconds(6);while(-not (Test-StudioControllerComplete $op)){if([DateTime]::UtcNow -gt $until){Stop-StudioController $op;throw 'Completion timed out'};Start-Sleep -Milliseconds 30}}
# A controller can exit while its descendant continues running. No GUI pipe
# must remain open until that service terminates.
$child="Start-Process -FilePath '"+$ps+"' -ArgumentList '-NoProfile -NonInteractive -Command Start-Sleep -Seconds 8' -WindowStyle Hidden; exit 0"
$op=Start-StudioController $ps (ChildArgs $child) $root Start
if($null -ne $op.Out -or $null -ne $op.Err){throw 'Start unexpectedly captures inherited pipes'}
Wait-Complete $op
$r=Complete-StudioController $op
if($r.ExitCode -ne 0){throw 'Start failed'}
$op=Start-StudioController $ps (ChildArgs "Write-Output 'status-ok'") $root Status
Wait-Complete $op
$r=Complete-StudioController $op
if($r.ExitCode -ne 0 -or $r.Output.Trim() -ne 'status-ok'){throw 'Status IPC failed'}
$op=Start-StudioController $ps (ChildArgs 'exit 3') $root Stop
Wait-Complete $op
if((Complete-StudioController $op).ExitCode -ne 3){throw 'Controller exit code not preserved'}
$op=Start-StudioController $ps (ChildArgs 'Start-Sleep -Seconds 20') $root Status
$op.Started=[DateTime]::UtcNow.AddSeconds(-31)
if(-not (Test-StudioControllerTimeout $op)){Stop-StudioController $op;throw 'Timeout not detected'}
Stop-StudioController $op
Write-Output 'controller lifecycle passed'
`;
  const result = spawnSync(powershell, ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-EncodedCommand',encode(script)], {cwd:root,encoding:'utf8',windowsHide:true,timeout:18000});
  assert.equal(result.status, 0, result.stderr || String(result.error));
  assert.match(result.stdout, /controller lifecycle passed/);
});
