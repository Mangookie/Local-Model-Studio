$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
$root=(Join-Path $PSScriptRoot '..\..');$baseUrl='http://127.0.0.1:8787'
$source=Join-Path $root 'launcher\Open-Launcher.ps1';$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Launcher syntax'}
$definition=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Show-ActivityPanel'},$true)
if(-not $definition){throw 'Activity function not found'}
$code=$definition.Extent.Text.Replace('$dialog.Title=', '$dialog.Opacity=0;$dialog.Title=')
$anchor='$timer.add_Tick($tick);$timer.Start()'
$insert=@'
$timer.add_Tick($tick);$timer.Start()
$probe=[Windows.Threading.DispatcherTimer]::new();$probe.Interval=[TimeSpan]::FromMilliseconds(300)
$t0=[DateTime]::UtcNow
$probe.add_Tick({
 if($resources.Text -like 'GPU *' -or ([DateTime]::UtcNow-$t0).TotalSeconds -gt 10){
  $probe.Stop();$testResult.OK=($resources.Text -like 'GPU *');$testResult.Active=$active.Text;$testResult.Models=$models.Text;$testResult.Waiting=$waiting.Text;$dialog.Close()
 }
}.GetNewClosure());$probe.Start()
'@
if(-not $code.Contains($anchor)){throw 'Missing timer'}
$code=$code.Replace($anchor,$insert)
$form=[Windows.Window]::new();$form.Opacity=0;$form.ShowInTaskbar=$false;$form.Width=100;$form.Height=100
$form.Resources['Base']=[Windows.Media.Brushes]::White;$form.Resources['WindowInk']=[Windows.Media.Brushes]::Black;$form.Resources['Muted']=[Windows.Media.Brushes]::DimGray;$form.Resources['Accent']=[Windows.Media.Brushes]::Purple
$testResult=@{OK=$false};$form.Show()
try{. ([scriptblock]::Create($code));Show-ActivityPanel;$testResult|ConvertTo-Json -Compress;if(-not $testResult.OK){throw 'Activity dialog did not render status'}}finally{$form.Close()}
