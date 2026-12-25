param([switch]$SelfTest,[switch]$RenderPreview,[switch]$LifecycleTest,[string]$PreviewDirectory)
$ErrorActionPreference='Stop'
try{[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)}catch{}
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$iconPath=Join-Path $PSScriptRoot 'LocalAIStudio.ico'
$manager=Join-Path $PSScriptRoot 'Manage-LocalAI.ps1'
$starter=Join-Path $root 'Start-LocalAI.ps1'
$psHost=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$baseUrl='http://127.0.0.1:8787'
$phoneUrl=''
$remoteFile=Join-Path $root 'data\remote-url.txt'
$remoteCandidate=$env:LOCAL_AI_REMOTE_URL
if(!$remoteCandidate -and (Test-Path -LiteralPath $remoteFile)){
    $remoteCandidate=[IO.File]::ReadAllText($remoteFile).Trim()
}
$remoteUri=$null
if($remoteCandidate -and [Uri]::TryCreate($remoteCandidate,[UriKind]::Absolute,[ref]$remoteUri) -and $remoteUri.Scheme -eq 'https' -and !$remoteUri.UserInfo -and !$remoteUri.Query -and !$remoteUri.Fragment){
    $phoneUrl=$remoteUri.AbsoluteUri
}
if(-not $SelfTest){
# One launcher instance in this Windows session.
$created=$false
$instanceName=if($LifecycleTest){'Local\LocalAIStudio.Launcher.LifecycleTest'}else{'Local\LocalAIStudio.Launcher.Gui.v1'}
$mutex=[Threading.Mutex]::new($true,$instanceName,[ref]$created)
$eventName=if($LifecycleTest){'Local\LocalAIStudio.Launcher.LifecycleTest.Show'}else{'Local\LocalAIStudio.Launcher.Gui.Show.v1'}
$showEvent=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,$eventName)
if(-not $created){$null=$showEvent.Set();$showEvent.Dispose();$mutex.Dispose();exit 0}
}

$script:shellIdentityReady=$false
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'LauncherShellIdentity.cs') -ErrorAction Stop
    if(-not $SelfTest){$null=[LocalAIStudio.ShellIdentity]::SetProcessIdentity()}
    $script:shellIdentityReady=$true
}catch{
    try{Add-Content -LiteralPath (Join-Path $root 'logs\launcher.error.log') -Value (('{0:u} Shell process identity: {1}' -f [DateTime]::UtcNow,$_.Exception.GetType().Name))}catch{}
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
$logPath=Join-Path $root 'logs\launcher.error.log'
trap {try { Add-Content -LiteralPath $logPath -Value (('{0:u} {1} {2}' -f [DateTime]::UtcNow,$_.Exception.GetType().Name,$_.ScriptStackTrace)) } catch{}; break}
function Get-Health {
    try {
        $request=[Net.HttpWebRequest][Net.WebRequest]::Create("$baseUrl/healthz")
        $request.Timeout=1500; $request.ReadWriteTimeout=1500; $request.Proxy=$null; $request.AllowAutoRedirect=$false
        $resp=$request.GetResponse()
        try {
            $reader=[IO.StreamReader]::new($resp.GetResponseStream())
            try {$data=$reader.ReadToEnd()|ConvertFrom-Json}finally{$reader.Dispose()}
            return ($data.status -eq 'ok' -and $data.service -eq 'local-ai-studio')
        }finally{$resp.Dispose()}
    }catch{return $false}
}

$reader=[Xml.XmlReader]::Create((Join-Path $PSScriptRoot 'Launcher.xaml'))
try{$form=[Windows.Markup.XamlReader]::Load($reader)}finally{$reader.Dispose()}
$logoPath=Join-Path $PSScriptRoot 'LocalAIStudio.png'
$logo=[Windows.Media.Imaging.BitmapImage]::new()
$logo.BeginInit();$logo.CacheOption=[Windows.Media.Imaging.BitmapCacheOption]::OnLoad;$logo.UriSource=[Uri]::new($logoPath);$logo.EndInit();$logo.Freeze()
$form.Icon=$logo;$form.FindName('BrandImage').Source=$logo
$form.add_SourceInitialized({
    if($script:shellIdentityReady -and -not $SelfTest -and -not $LifecycleTest){
        try{
            $hwnd=([Windows.Interop.WindowInteropHelper]::new($form)).Handle
            $wscript=Join-Path $env:WINDIR 'System32\wscript.exe'
            $relaunch='"'+$wscript+'" //B "'+(Join-Path $PSScriptRoot 'Launch-Studio.vbs')+'"'
            [LocalAIStudio.ShellIdentity]::SetWindowIdentity($hwnd,$relaunch,$iconPath)
        }catch{
            try{Add-Content -LiteralPath (Join-Path $root 'logs\launcher.error.log') -Value (('{0:u} Shell window identity: {1}' -f [DateTime]::UtcNow,$_.Exception.GetType().Name))}catch{}
        }
    }
})

$icon=[Drawing.Icon]::new($iconPath,32,32)
$brushes=[Windows.Media.BrushConverter]::new()
function Brush($s){return $brushes.ConvertFromString($s)}
$accent=Brush '#76E4D2';$green=Brush '#9AF2CC';$red=Brush '#FFC5CD';$muted=Brush '#B4C0D3'
$overall=$form.FindName('Overall');$detail=$form.FindName('Detail');$note=$form.FindName('Note')
$noteSurface=$form.FindName('NoteSurface');$shellScale=$form.FindName('ShellScale');$shellFrame=$form.FindName('ShellFrame')
function Set-Note([string]$message,[switch]$ErrorState){
    $note.Text=$message
    $noteSurface.SetResourceReference([Windows.Controls.Border]::BackgroundProperty,$(if($ErrorState){'ErrorBg'}else{'NoteBg'}))
    $noteSurface.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,$(if($ErrorState){'ErrorEdge'}else{'FooterEdge'}))
    $note.SetResourceReference([Windows.Controls.TextBlock]::ForegroundProperty,$(if($ErrorState){'Danger'}else{'FooterText'}))
}
function Start-ShellTransition([double]$fromOpacity,[double]$toOpacity,[double]$fromScale,[double]$toScale,[int]$duration){
    $form.BeginAnimation([Windows.UIElement]::OpacityProperty,$null);$form.Opacity=$toOpacity
    foreach($prop in @([Windows.Media.ScaleTransform]::ScaleXProperty,[Windows.Media.ScaleTransform]::ScaleYProperty)){
        $shellScale.BeginAnimation($prop,$null);$shellScale.SetValue($prop,$toScale)
    }
    if($LifecycleTest -or -not [Windows.SystemParameters]::ClientAreaAnimation){return}
    $ease=[Windows.Media.Animation.CubicEase]::new()
    $ease.EasingMode=if($fromOpacity -lt $toOpacity){'EaseOut'}else{'EaseIn'}
    $time=[Windows.Duration]::new([TimeSpan]::FromMilliseconds($duration))
    $fade=[Windows.Media.Animation.DoubleAnimation]::new($fromOpacity,$toOpacity,$time)
    $fade.EasingFunction=$ease;$fade.FillBehavior='Stop'
    $scale=[Windows.Media.Animation.DoubleAnimation]::new($fromScale,$toScale,$time)
    $scale.EasingFunction=$ease;$scale.FillBehavior='Stop'
    $form.BeginAnimation([Windows.UIElement]::OpacityProperty,$fade)
    foreach($prop in @([Windows.Media.ScaleTransform]::ScaleXProperty,[Windows.Media.ScaleTransform]::ScaleYProperty)){$shellScale.BeginAnimation($prop,$scale)}
}
$heroDot=$form.FindName('HeroDot')
$start=$form.FindName('Start');$stop=$form.FindName('Stop');$open=$form.FindName('Open');$copy=$form.FindName('Copy');$phone=$form.FindName('Phone');$refresh=$form.FindName('Refresh');$hide=$form.FindName('Hide')
$values=@{Studio=$form.FindName('StudioState');Ollama=$form.FindName('OllamaState');ComfyUI=$form.FindName('ComfyUIState')}
$dots=@{Studio=$form.FindName('StudioDot');Ollama=$form.FindName('OllamaDot');ComfyUI=$form.FindName('ComfyUIDot')}

$darkPalette=@{WindowInk='#F3E8DE';Base='#211C19';ShellEdge='#54463D';Card='#2D2521';CardEdge='#54463D';Muted='#B9A79A';Accent='#D8AA91';Mint='#A6C4AC';Danger='#F2ADA0';HeroInk='#F3E8DE';HeroMuted='#C8B5A7';ControlBg='#352B26';ControlText='#F3E8DE';ControlEdge='#54463D';DisabledBg='#29231F';DisabledEdge='#453A33';DisabledText='#A59284';HoverEdge='#D8AA91';HoverOverlay='#FFF0E2';PrimaryText='#2C201A';PrimaryEdge='#D8AA91';StopBg='#392925';StopEdge='#6D4940';StopText='#F0B3A6';PillBg='#29211E';PillEdge='#54463D';FooterEdge='#54463D';FooterText='#B9A79A';FooterLabel='#B9A79A';DotNeutral='#A59284';HeroEdge='#6B574A';HeroGlow='#D8AA91';BusyTrack='#54463D';ErrorBg='#392925';ErrorEdge='#815449';NoteBg='#29211E'}
$lightPalette=@{WindowInk='#30241E';Base='#F5EEE5';ShellEdge='#D8C6B6';Card='#FFF9F1';CardEdge='#D8C6B6';Muted='#756457';Accent='#905C48';Mint='#49735B';Danger='#9B4839';HeroInk='#30241E';HeroMuted='#756457';ControlBg='#F9F3EB';ControlText='#30241E';ControlEdge='#D8C6B6';DisabledBg='#EFE5D9';DisabledEdge='#DFD0C2';DisabledText='#88776B';HoverEdge='#905C48';HoverOverlay='#905C48';PrimaryText='#FFF9F1';PrimaryEdge='#905C48';StopBg='#F7E5DF';StopEdge='#DBB9AC';StopText='#913E30';PillBg='#EFE5D9';PillEdge='#D8C6B6';FooterEdge='#D8C6B6';FooterText='#756457';FooterLabel='#756457';DotNeutral='#88776B';HeroEdge='#D8C6B6';HeroGlow='#A76F56';BusyTrack='#DFD0C2';ErrorBg='#F7E5DF';ErrorEdge='#D2A89B';NoteBg='#EFE5D9'}
$themePath=Join-Path $PSScriptRoot 'launcher-theme.json'
$script:theme='dark'
$themeButton=$form.FindName('Theme')
if(-not [Windows.SystemParameters]::ClientAreaAnimation){foreach($n in @('Start','Stop','Open','Copy','Phone','Refresh','Hide','Theme','Minimize','Close','StudioCard','TextCard','MediaCard')){$form.FindName($n).Tag='Reduced'}}
$busyTrack=$form.FindName('BusyTrack');$busySlide=$form.FindName('BusySlide')
function Gradient($stops){
    $g=[Windows.Media.LinearGradientBrush]::new();$g.StartPoint=[Windows.Point]::new(0,0);$g.EndPoint=[Windows.Point]::new(1,1)
    foreach($entry in $stops){$g.GradientStops.Add([Windows.Media.GradientStop]::new([Windows.Media.ColorConverter]::ConvertFromString([string]$entry.Color),[double]$entry.Offset))}
    return $g
}

# Compact neural field, rendered entirely by WPF; no browser, worker threads or GPU jobs.
$hero=$form.FindName('StatusHero')
$neuralCanvas=$form.FindName('NeuralCanvas')
$fieldGlow=$form.FindName('FieldGlow');$fieldTail=$form.FindName('FieldTail')
$script:fieldPoints=@();$script:fieldEdges=@()
$script:fieldYaw=.4;$script:fieldPitch=.15
$script:fieldX=.52;$script:fieldY=.50;$script:tailX=.52;$script:tailY=.50
$script:targetX=.52;$script:targetY=.50;$script:fieldAlpha=0.0;$script:fieldHover=$false
$script:fieldTimer=$null
function Field-Radial($stops,[double]$rx,[double]$ry){
    $brush=[Windows.Media.RadialGradientBrush]::new()
    $brush.RadiusX=$rx;$brush.RadiusY=$ry
    foreach($entry in $stops){$brush.GradientStops.Add([Windows.Media.GradientStop]::new([Windows.Media.ColorConverter]::ConvertFromString([string]$entry.Color),[double]$entry.Offset))}
    return $brush
}
# The globe has a translucent atmosphere and two orbital rings.
$atmos=[Windows.Shapes.Ellipse]::new();$atmos.Width=79;$atmos.Height=79
[Windows.Controls.Canvas]::SetLeft($atmos,13.5);[Windows.Controls.Canvas]::SetTop($atmos,1.5)
$null=$neuralCanvas.Children.Add($atmos)
$ring=[Windows.Shapes.Ellipse]::new();$ring.Width=70;$ring.Height=70;$ring.StrokeThickness=.65
[Windows.Controls.Canvas]::SetLeft($ring,18);[Windows.Controls.Canvas]::SetTop($ring,6);$ring.Opacity=.45
$null=$neuralCanvas.Children.Add($ring)
$orbit=[Windows.Shapes.Ellipse]::new();$orbit.Width=91;$orbit.Height=27;$orbit.StrokeThickness=.8;$orbit.Opacity=.35
$orbit.RenderTransformOrigin=[Windows.Point]::new(.5,.5);$orbit.RenderTransform=[Windows.Media.RotateTransform]::new(-22)
[Windows.Controls.Canvas]::SetLeft($orbit,7.5);[Windows.Controls.Canvas]::SetTop($orbit,27.5);$null=$neuralCanvas.Children.Add($orbit)
$count=46
for($i=0;$i -lt $count;$i++){
    $y=1.0-2.0*($i+.5)/$count;$r=[Math]::Sqrt([Math]::Max(0,1.0-$y*$y));$phi=$i*2.399963229728653
    $shape=[Windows.Shapes.Ellipse]::new();$shape.Width=3;$shape.Height=3;$shape.IsHitTestVisible=$false
    $kind=if($i%5 -eq 0){'mint'}elseif($i%3 -eq 0){'peach'}else{'violet'}
    $script:fieldPoints+=@([pscustomobject]@{X=$r*[Math]::Cos($phi);Y=$y;Z=$r*[Math]::Sin($phi);PX=0.0;PY=0.0;Depth=0.0;Kind=$kind;Shape=$shape})
}
# A sparse set of constellation links keeps the neural character without visual noise.
foreach($i in @(1,4,7,10,13,16,19,22,25,29,32,35)){
    $line=[Windows.Shapes.Line]::new();$line.StrokeThickness=.55;$line.IsHitTestVisible=$false
    $null=$neuralCanvas.Children.Add($line)
    $script:fieldEdges+=@([pscustomobject]@{A=$i;B=($i+8)%$count;Shape=$line})
}
foreach($p in $script:fieldPoints){$null=$neuralCanvas.Children.Add($p.Shape)}
function Update-NeuralTheme($mode){
    if($mode -eq 'light'){
        $atmos.Fill=Field-Radial @(@{Color='#22B98D72';Offset=0},@{Color='#14D8AA91';Offset=.55},@{Color='#00D8AA91';Offset=1}) .5 .5
        $ring.Stroke=Brush '#A7836B';$orbit.Stroke=Brush '#B7856F'
        $violet=Brush '#905C48';$peach=Brush '#AE684A';$mint=Brush '#49735B'
        $fieldGlow.Background=Field-Radial @(@{Color='#66E5C8AA';Offset=0},@{Color='#36D8AA91';Offset=.38},@{Color='#00E5C8AA';Offset=1}) .28 .94
        $fieldTail.Background=Field-Radial @(@{Color='#45D8AA91';Offset=0},@{Color='#00D8AA91';Offset=1}) .36 .95
    }else{
        $atmos.Fill=Field-Radial @(@{Color='#35B99A7F';Offset=0},@{Color='#18D8AA91';Offset=.6},@{Color='#00D8AA91';Offset=1}) .5 .5
        $ring.Stroke=Brush '#D8AA91';$orbit.Stroke=Brush '#E6BCA3'
        $violet=Brush '#DDC4AC';$peach=Brush '#D8AA91';$mint=Brush '#A6C4AC'
        $fieldGlow.Background=Field-Radial @(@{Color='#56D8AA91';Offset=0},@{Color='#30C7A084';Offset=.38},@{Color='#00D8AA91';Offset=1}) .28 .94
        $fieldTail.Background=Field-Radial @(@{Color='#38C7A084';Offset=0},@{Color='#00C7A084';Offset=1}) .36 .95
    }
    foreach($p in $script:fieldPoints){$p.Shape.Fill=if($p.Kind -eq 'mint'){$mint}elseif($p.Kind -eq 'peach'){$peach}else{$violet}}
    foreach($edge in $script:fieldEdges){$edge.Shape.Stroke=$violet}
    $fieldGlow.Background.Center=[Windows.Point]::new($script:fieldX,$script:fieldY)
    $fieldGlow.Background.GradientOrigin=$fieldGlow.Background.Center
    $fieldTail.Background.Center=[Windows.Point]::new($script:tailX,$script:tailY)
    $fieldTail.Background.GradientOrigin=$fieldTail.Background.Center
}
function Render-NeuralField([double]$yaw,[double]$pitch){
    $cy=[Math]::Cos($yaw);$sy=[Math]::Sin($yaw);$cp=[Math]::Cos($pitch);$sp=[Math]::Sin($pitch)
    foreach($p in $script:fieldPoints){
        $x=$p.X*$cy+$p.Z*$sy;$z=-$p.X*$sy+$p.Z*$cy
        $y=$p.Y*$cp-$z*$sp;$depth=$p.Y*$sp+$z*$cp
        $perspective=1.0+.12*$depth
        $p.PX=53.0+$x*32.5*$perspective;$p.PY=41.0+$y*32.5*$perspective;$p.Depth=$depth
        $front=($depth+1.0)/2.0;$size=1.8+3.1*$front;$p.Shape.Width=$size;$p.Shape.Height=$size
        $p.Shape.Opacity=.24+.72*$front
        [Windows.Controls.Canvas]::SetLeft($p.Shape,$p.PX-$size/2)
        [Windows.Controls.Canvas]::SetTop($p.Shape,$p.PY-$size/2)
        [Windows.Controls.Panel]::SetZIndex($p.Shape,10+[int](20*$front))
    }
    foreach($e in $script:fieldEdges){
        $p=$script:fieldPoints[$e.A];$q=$script:fieldPoints[$e.B]
        $e.Shape.X1=$p.PX;$e.Shape.Y1=$p.PY;$e.Shape.X2=$q.PX;$e.Shape.Y2=$q.PY
        $e.Shape.Opacity=.06+.25*([Math]::Max(-1,[Math]::Min($p.Depth,$q.Depth))+1)/2
    }
}
function Paint-FieldLight {
    $fieldGlow.Background.Center=[Windows.Point]::new($script:fieldX,$script:fieldY)
    $fieldGlow.Background.GradientOrigin=$fieldGlow.Background.Center
    $fieldTail.Background.Center=[Windows.Point]::new($script:tailX,$script:tailY)
    $fieldTail.Background.GradientOrigin=$fieldTail.Background.Center
    $fieldGlow.Opacity=.64*$script:fieldAlpha;$fieldTail.Opacity=.46*$script:fieldAlpha
}
function Reset-NeuralField {
    if($script:fieldTimer){$script:fieldTimer.Stop()}
    $script:fieldHover=$false;$script:fieldAlpha=0.0;$fieldGlow.Opacity=0;$fieldTail.Opacity=0
}
function Step-NeuralField([switch]$Test) {
    if(-not $Test -and (-not $form.IsVisible -or -not [Windows.SystemParameters]::ClientAreaAnimation)){Reset-NeuralField;return}
    $goal=if($script:fieldHover){1.0}else{0.0}
    $script:fieldAlpha+=($goal-$script:fieldAlpha)*.14
    $script:fieldX+=($script:targetX-$script:fieldX)*.27;$script:fieldY+=($script:targetY-$script:fieldY)*.27
    $script:tailX+=($script:targetX-$script:tailX)*.085;$script:tailY+=($script:targetY-$script:tailY)*.085
    $script:fieldYaw+=.024+$(if($script:fieldHover){($script:targetX-.5)*.045}else{0})
    $targetPitch=.15+($script:targetY-.5)*.48;$script:fieldPitch+=($targetPitch-$script:fieldPitch)*.13
    Render-NeuralField $script:fieldYaw $script:fieldPitch
    Paint-FieldLight
    if(-not $script:fieldHover -and $script:fieldAlpha -lt .025){Reset-NeuralField}
}

function Apply-Theme([string]$mode,[bool]$save=$false){
    if($mode -notin @('dark','light')){$mode='dark'}
    $script:theme=$mode;$palette=if($mode -eq 'light'){$lightPalette}else{$darkPalette}
    foreach($key in $palette.Keys){$form.Resources[$key]=Brush $palette[$key]}
    if($mode -eq 'light'){
        $form.Resources['ShellBg']=Brush '#F5EEE5'
        $form.Resources['HeroBg']=Brush '#FFF9F1'
        $form.Resources['PrimaryButton']=Brush '#905C48'
        $themeButton.Content='Тёмная'
    }else{
        $form.Resources['ShellBg']=Brush '#211C19'
        $form.Resources['HeroBg']=Brush '#2D2521'
        $form.Resources['PrimaryButton']=Brush '#D8AA91'
        $themeButton.Content='Светлая'
    }
    $script:accent=Brush $palette.Accent;$script:green=Brush $palette.Mint;$script:red=Brush $palette.Danger;$script:muted=Brush $palette.Muted
    Update-NeuralTheme $mode;Render-NeuralField $script:fieldYaw $script:fieldPitch
    if($save){try{[IO.File]::WriteAllText($themePath,('{"theme":"'+$mode+'"}'),[Text.UTF8Encoding]::new($false))}catch{};if(-not $SelfTest -and $form.IsVisible){Start-ShellTransition .84 1.0 1.0 1.0 200}}
    if($script:services.Count -eq 3){Paint-Status;if($script:transitionKind){$overall.Text=if($script:transitionKind -eq 'Start'){'Запуск сервисов…'}else{'Остановка сервисов…'};$heroDot.Fill=$accent;$detail.Text='Ожидаю завершения. Команда занята.'}}
}
if(Test-Path -LiteralPath $themePath){try{$script:theme=([IO.File]::ReadAllText($themePath)|ConvertFrom-Json).theme}catch{}}
Apply-Theme $script:theme
function Set-BusyIndicator([bool]$show){
    if($show){
        $busyTrack.Visibility='Visible'
        if([Windows.SystemParameters]::ClientAreaAnimation){
            $travel=[Math]::Max(580,$busyTrack.ActualWidth)
            $anim=[Windows.Media.Animation.DoubleAnimation]::new(-132.0,[double]$travel,[Windows.Duration]::new([TimeSpan]::FromMilliseconds(1100)))
            $anim.RepeatBehavior=[Windows.Media.Animation.RepeatBehavior]::Forever
            $busySlide.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$anim)
        }else{$busySlide.X=0}
    }else{$busySlide.BeginAnimation([Windows.Media.TranslateTransform]::XProperty,$null);$busySlide.X=0;$busyTrack.Visibility='Collapsed'}
}

if($SelfTest){
    $bmp=$icon.ToBitmap();try{
        $sample=$bmp.GetPixel(16,16);if($sample.G -lt 100 -or $sample.B -lt 100){throw 'Icon pixel check failed'}
        Write-Output 'Icon: 32-bit DIB center pixel verified'
    }finally{$bmp.Dispose();$icon.Dispose()}
    $rows=(& $psHost -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File $manager -Action Status | ConvertFrom-Json)
    if($LASTEXITCODE -ne 0 -or $rows.Count -ne 3){exit 4}
    function Render-Preview($suffix){
        $visual=$form.Content;$visual.Measure([Windows.Size]::new($form.Width,$form.Height));$visual.Arrange([Windows.Rect]::new(0,0,$form.Width,$form.Height));$visual.UpdateLayout()
        if(-not $phone -or $phone.ActualWidth -lt 126 -or $phone.ActualHeight -lt 36 -or ($phoneUrl -and (([Uri]$phoneUrl).Scheme -ne 'https' -or ([Uri]$phoneUrl).UserInfo))){throw 'Phone address button layout/URL failed'}
        $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new([int]$form.Width,[int]$form.Height,96,96,[Windows.Media.PixelFormats]::Pbgra32)
        $bitmap.Render($visual);$encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
        $outDir=if($PreviewDirectory){$PreviewDirectory}else{$PSScriptRoot};$stream=[IO.File]::Open((Join-Path $outDir ('launcher-preview-'+$suffix+'.png')),[IO.FileMode]::Create);try{$encoder.Save($stream)}finally{$stream.Dispose()}
    }
    $previewOwned=(($rows|Where-Object name -eq 'Studio').state -eq 'owned')
    foreach($mode in @('dark','light')){
        Apply-Theme $mode
        foreach($row in $rows){
            $l=$values[$row.name];$dot=$dots[$row.name]
            switch($row.state){'owned'{$l.Text='Запущен';$l.Foreground=$green;$dot.Fill=$green};'offline'{if($row.name -in @('ComfyUI','Ollama') -and $previewOwned){$l.Text='По запросу';$l.Foreground=$accent;$dot.Fill=$accent}else{$l.Text='Выключен';$l.Foreground=$muted;$dot.Fill=$muted}};default{$l.Text='Чужой процесс';$l.Foreground=$red;$dot.Fill=$red}}
        }
        $overall.Text=if(($rows|Where-Object name -eq 'Studio').state -eq 'owned'){'Studio работает'}else{'Studio выключен'}
        $heroDot.Fill=$green;$detail.Text='Проверено состояние локальных сервисов.';$start.IsEnabled=$false
        if($RenderPreview){Render-Preview $mode;$script:fieldX=.62;$script:fieldY=.43;$script:tailX=.48;$script:tailY=.56;$script:fieldAlpha=.95;Render-NeuralField 1.12 .33;Paint-FieldLight;Render-Preview ('planet-'+$mode);$script:fieldAlpha=0;$fieldGlow.Opacity=0;$fieldTail.Opacity=0;Render-NeuralField $script:fieldYaw $script:fieldPitch}
    }
    if($RenderPreview){Apply-Theme 'dark';foreach($row in $rows){if($row.state -eq 'owned'){$values[$row.name].Foreground=$green;$dots[$row.name].Fill=$green}};$overall.Text='Запуск сервисов…';$heroDot.Fill=$accent;$detail.Text='Ожидаю готовности. Команда занята.';$busyTrack.Visibility='Visible';$busySlide.X=100;$open.IsEnabled=$false;$stop.IsEnabled=$false;$form.Content.InvalidateMeasure();Render-Preview 'busy'}
    if($RenderPreview){
        $busyTrack.Visibility='Collapsed';foreach($value in $values.Values){$value.Text='Не проверен';$value.Foreground=$muted};foreach($dot in $dots.Values){$dot.Fill=$muted};$overall.Text='Статус недоступен';$heroDot.Fill=$red;$detail.Text='Обновите статус; управление временно отключено.'
        $hero.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,'ErrorEdge');Set-Note 'Не удалось проверить службы. Нажмите «Обновить статус».' -ErrorState
        Render-Preview 'error'
        Set-Note 'Закрытие окна не останавливает сервер.';$hero.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,'HeroEdge')
    }
    Reset-NeuralField;$script:fieldHover=$true;$script:targetX=.82;$script:targetY=.28
    $oldYaw=$script:fieldYaw;$oldX=$script:fieldX;$watch=[Diagnostics.Stopwatch]::StartNew()
    for($i=0;$i -lt 18;$i++){Step-NeuralField -Test}
    $watch.Stop()
    if($script:fieldYaw -eq $oldYaw -or $script:fieldX -le $oldX -or $fieldGlow.Opacity -lt .4){throw 'Neural field pointer response test failed'}
    $script:fieldHover=$false
    for($i=0;$i -lt 40;$i++){Step-NeuralField -Test}
    if($fieldGlow.Opacity -ne 0 -or $fieldTail.Opacity -ne 0){throw 'Neural field fade-out test failed'}
    Write-Output ("Neural field: 46 particles, {0:N1} ms/frame, pointer response and fade-out verified" -f ($watch.Elapsed.TotalMilliseconds/18))
    if(($rows | Where-Object name -eq 'Studio').state -eq 'owned' -and -not (Get-Health)){exit 5}
    $themePath=Join-Path $PSScriptRoot ('theme-self-test-'+[Guid]::NewGuid().ToString('N')+'.json'); try{Apply-Theme 'light' $true;if(([IO.File]::ReadAllText($themePath)|ConvertFrom-Json).theme -ne 'light'){throw 'Theme persistence failed'}}finally{if(Test-Path -LiteralPath $themePath){Remove-Item -LiteralPath $themePath -Force}}; Write-Output 'WPF UI, layout, icon, theme persistence and service health: OK'
    exit 0
}


$script:services=@();$script:op=$null;$script:lastRefresh=[DateTime]::MinValue
$script:exitRequested=$false;$script:transitionKind=$null;$script:transitionUntil=[DateTime]::MinValue;$script:copiedKey=$null;$script:copyExpiry=[DateTime]::MinValue
$menu=[Windows.Forms.ContextMenuStrip]::new()
function MenuItem($text,$handler){$item=[Windows.Forms.ToolStripMenuItem]::new($text);$item.add_Click($handler);$null=$menu.Items.Add($item);return $item}
$hideTimer=[Windows.Threading.DispatcherTimer]::new();$hideTimer.Interval=[TimeSpan]::FromMilliseconds(175)
$hideTimer.add_Tick({$hideTimer.Stop();$form.Hide();Start-ShellTransition 1 1 1 1 1})
function Hide-Panel {
    Reset-NeuralField
    if($script:exitRequested -or -not $form.IsVisible -or $hideTimer.IsEnabled){return}
    if($LifecycleTest -or -not [Windows.SystemParameters]::ClientAreaAnimation){$form.Hide();return}
    Start-ShellTransition ([double]$form.Opacity) 0.0 1.0 .985 170; $hideTimer.Start()
}
function Minimize-Panel {
    if($script:exitRequested){return}
    Reset-NeuralField
    if($hideTimer.IsEnabled){$hideTimer.Stop()}
    Start-ShellTransition 1 1 1 1 1
    if($LifecycleTest){$form.Opacity=0}
    $form.WindowState='Minimized'
}
function Bring-Panel{
    if($script:exitRequested){return}
    if($hideTimer.IsEnabled){$hideTimer.Stop();$form.BeginAnimation([Windows.UIElement]::OpacityProperty,$null)}
    if(-not $form.IsVisible){
        $form.BeginAnimation([Windows.UIElement]::OpacityProperty,$null)
        $fadeEnabled=(-not $LifecycleTest -and [Windows.SystemParameters]::ClientAreaAnimation)
        $form.Opacity=if($fadeEnabled -or $LifecycleTest){0}else{1}
        $form.WindowState='Normal';$form.Show()
        if($fadeEnabled){Start-ShellTransition 0 1 .985 1 210}
    }else{
        Start-ShellTransition 1 1 1 1 1; if($LifecycleTest){$form.Opacity=0};$form.WindowState='Normal'
    }
    if(-not $LifecycleTest){$null=$form.Activate();$form.Topmost=$true;$form.Topmost=$false}
}
$closeTimer=[Windows.Threading.DispatcherTimer]::new();$closeTimer.Interval=[TimeSpan]::FromMilliseconds(175)
$closeTimer.add_Tick({$closeTimer.Stop();$form.Close()})
function Close-Panel{
    if($script:op -and $script:op.Kind -in @('Start','Stop')){Set-Note 'Дождитесь завершения команды запуска или остановки.' -ErrorState;return}
    $form.Close()
}
$null=MenuItem 'Показать управление' {Bring-Panel}
$null=$menu.Items.Add([Windows.Forms.ToolStripSeparator]::new())
$startMenu=MenuItem 'Запустить сервер' {Begin-Start}
$openMenu=MenuItem 'Открыть сайт' {Open-Site}
$null=MenuItem 'Скопировать адрес для телефона' {Copy-PhoneAddress}
$stopMenu=MenuItem 'Остановить сервер' {Begin-Stop}
$refreshMenu=MenuItem 'Обновить статус' {Begin-Operation 'Status'}
$null=$menu.Items.Add([Windows.Forms.ToolStripSeparator]::new())
$null=MenuItem 'Выйти из приложения (сервер останется включён)' {Close-Panel}
$tray=[Windows.Forms.NotifyIcon]::new();$tray.Icon=$icon;$tray.Visible=(-not $LifecycleTest);$tray.Text='Local AI Studio';$tray.ContextMenuStrip=$menu;$tray.add_DoubleClick({Bring-Panel})
function Has-State($state){return @($script:services|Where-Object state -eq $state).Count -gt 0}
function Studio-Owned{return @($script:services|Where-Object { $_.name -eq 'Studio' -and $_.state -eq 'owned'}).Count -eq 1}
function Update-Buttons{
    $ready=(-not $script:op -and -not $script:transitionKind -and $script:services.Count -eq 3)
    $start.IsEnabled=$startMenu.Enabled=($ready -and -not (Has-State foreign) -and (@($script:services|Where-Object { $_.name -eq 'Studio' -and $_.state -eq 'offline'}).Count -gt 0))
    $stop.IsEnabled=$stopMenu.Enabled=($ready -and (Has-State owned) -and -not (Has-State foreign))
    $open.IsEnabled=$openMenu.Enabled=(-not $script:transitionKind -and (Studio-Owned) -and (-not $script:op -or $script:op.Kind -eq 'Status'))
    $refresh.IsEnabled=$refreshMenu.Enabled=(-not $script:op)
}
function Paint-Status {
    $hero.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,$(if(Has-State foreign){'ErrorEdge'}else{'HeroEdge'}))
    foreach($row in $script:services){
        $l=$values[$row.name];$dot=$dots[$row.name];if(-not $l){continue}
        switch($row.state){
            'owned'{$l.Text='Запущен';$l.Foreground=$green;$dot.Fill=$green}
            'offline'{if($row.name -in @('ComfyUI','Ollama') -and (Studio-Owned)){$l.Text='По запросу';$l.Foreground=$accent;$dot.Fill=$accent}else{$l.Text='Выключен';$l.Foreground=$muted;$dot.Fill=$muted}}
            default{$l.Text='Чужой процесс';$l.Foreground=$red;$dot.Fill=$red}
        }
    }
    if(Has-State foreign){$overall.Text='Порт занят';$heroDot.Fill=$red;$detail.Text='Управление заблокировано для безопасности.'}
    elseif(Studio-Owned){$healthy=Get-Health;$overall.Text=if($healthy){'Studio работает'}else{'Studio запущен'};$heroDot.Fill=$green;$detail.Text=if($healthy){'Локальный веб-сервис отвечает.'}else{'Процесс подтверждён; проверка API пока не отвечает.'}}
    elseif(Has-State owned){$overall.Text='Часть движков запущена';$heroDot.Fill=$accent;$detail.Text='Нажмите «Запустить», чтобы запустить веб-сервер.'}
    else{$overall.Text='Studio выключен';$heroDot.Fill=$muted;$detail.Text='Нажмите «Запустить», чтобы включить сервисы.'}
    $tray.Text='Local AI Studio — '+$(if(Has-State foreign){'проверить'}elseif(Studio-Owned){'запущен'}else{'выключен'})
}
function Begin-Operation([string]$kind){
    if($script:op -or $script:exitRequested){return}
    try{
        $file=if($kind -eq 'Start'){$starter}else{$manager}
        $arguments='-NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "'+$file+'"'
        if($kind -ne 'Start'){$arguments+=' -Action '+$kind}
        $info=[Diagnostics.ProcessStartInfo]::new($psHost,$arguments);$info.WorkingDirectory=$root;$info.CreateNoWindow=$true;$info.UseShellExecute=$false
        $info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true;$info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false);$info.StandardErrorEncoding=[Text.UTF8Encoding]::new($false)
        $p=[Diagnostics.Process]::new();$p.StartInfo=$info
        if(-not $p.Start()){throw 'Не удалось запустить сценарий.'}
        $script:op=@{Kind=$kind;Process=$p;Out=$p.StandardOutput.ReadToEndAsync();Err=$p.StandardError.ReadToEndAsync();Started=[DateTime]::UtcNow}
        $script:lastRefresh=[DateTime]::UtcNow
        if($kind -in @('Start','Stop')){$script:transitionKind=$kind;$script:transitionUntil=[DateTime]::UtcNow.AddSeconds(150);Set-BusyIndicator $true}
        if($kind -eq 'Start'){$overall.Text='Запуск сервисов…';$heroDot.Fill=$accent;Set-Note 'Существующие службы не перезапускаются.'}
        if($kind -eq 'Stop'){$overall.Text='Остановка сервисов…';$heroDot.Fill=$accent}
    }catch{Set-Note 'Не удалось запустить проверку или управление.' -ErrorState;$script:op=$null;$script:transitionKind=$null;Set-BusyIndicator $false}
    Update-Buttons
}
function Begin-Start{if($start.IsEnabled){Begin-Operation 'Start'}}
function Begin-Stop{
    if(-not $stop.IsEnabled){return}
    Bring-Panel
    $answer=[Windows.MessageBox]::Show($form,'Остановить Local AI Studio и его локальные движки? Незавершённые AI-задачи будут прерваны. Модели и файлы не удаляются.','Остановка сервера','YesNo','Warning','No')
    if($answer -eq [Windows.MessageBoxResult]::Yes){Begin-Operation 'Stop'}
}
function Open-Site{
    if($open.IsEnabled){
        try{Start-Process $baseUrl;Set-Note 'Сайт открыт в браузере по локальному адресу.'}catch{Set-Note 'Не удалось открыть браузер.' -ErrorState}
    }
}
function Copy-PhoneAddress{
    if(!$phoneUrl){Set-Note 'Настройте приватный HTTPS-адрес в data/remote-url.txt.' -ErrorState;return}
    try{[Windows.Clipboard]::SetText($phoneUrl);Set-Note 'Приватный адрес Studio скопирован. На телефоне подключись к своей сети Tailscale.'}catch{Set-Note 'Не удалось скопировать адрес.' -ErrorState}
}
function Copy-Key{
    try{
        $key=[IO.File]::ReadAllText((Join-Path $root 'data\access-token.txt')).Trim()
        if([string]::IsNullOrWhiteSpace($key)){throw 'Ключ пуст'}
        [Windows.Clipboard]::SetText($key);$script:copiedKey=$key;$script:copyExpiry=[DateTime]::UtcNow.AddSeconds(45)
        Set-Note 'Ключ скопирован по вашей команде. Очистка через 45 секунд, если он ещё в буфере.'
    }catch{Set-Note 'Не удалось скопировать локальный ключ.' -ErrorState}
}
function Clear-Key{
    if($script:copiedKey){
        try{if([Windows.Clipboard]::ContainsText() -and [Windows.Clipboard]::GetText() -ceq $script:copiedKey){[Windows.Clipboard]::Clear()}}catch{}
        $script:copiedKey=$null
    }
}

function Show-ActivityPanel([switch]$RenderOnly) {
    Add-Type -AssemblyName System.Net.Http
    $dialog=[Windows.Window]::new();$dialog.Title='Studio · Задачи и ресурсы';if(-not $RenderOnly){$dialog.Owner=$form};$dialog.ShowInTaskbar=$false;$dialog.WindowStartupLocation='CenterOwner';$dialog.Width=650;$dialog.Height=555;$dialog.MinWidth=460;$dialog.MinHeight=390;$dialog.Background=$form.Resources['Base'];$dialog.Foreground=$form.Resources['WindowInk'];$dialog.FontFamily=[Windows.Media.FontFamily]::new('Segoe UI')
    $scroll=[Windows.Controls.ScrollViewer]::new();$scroll.VerticalScrollBarVisibility='Auto';$dialog.Content=$scroll
    $stack=[Windows.Controls.StackPanel]::new();$stack.Margin=[Windows.Thickness]::new(22);$scroll.Content=$stack
    $ink=$form.Resources['WindowInk'];$muted=$form.Resources['Muted'];$accentBrush=$form.Resources['Accent']
    function Add-Label($text,$size,$color,$bold=$false){$label=[Windows.Controls.TextBlock]::new();$label.Text=$text;$label.FontSize=$size;$label.Foreground=$color;$label.TextWrapping='Wrap';$label.Margin=[Windows.Thickness]::new(0,3,0,9);if($bold){$label.FontWeight=[Windows.FontWeights]::SemiBold};[void]$stack.Children.Add($label);return $label}
    function Add-Section([string]$caption,[string]$initial){
        $section=[Windows.Controls.Border]::new();$section.Background=$form.Resources['Card'];$section.BorderBrush=$form.Resources['CardEdge'];$section.BorderThickness=[Windows.Thickness]::new(1);$section.CornerRadius=[Windows.CornerRadius]::new(12);$section.Padding=[Windows.Thickness]::new(14,11,14,10);$section.Margin=[Windows.Thickness]::new(0,0,0,8)
        $part=[Windows.Controls.StackPanel]::new();$section.Child=$part;[void]$stack.Children.Add($section)
        $heading=[Windows.Controls.TextBlock]::new();$heading.Text=$caption;$heading.FontSize=14;$heading.FontWeight=[Windows.FontWeights]::SemiBold;$heading.Foreground=$ink;$heading.Margin=[Windows.Thickness]::new(0,0,0,6);$heading.TextWrapping='Wrap';[void]$part.Children.Add($heading)
        $value=[Windows.Controls.TextBlock]::new();$value.Text=$initial;$value.FontSize=13;$value.Foreground=$muted;$value.TextWrapping='Wrap';[void]$part.Children.Add($value);return $value
    }
    $title=Add-Label 'Центр активности' 25 $ink
    $title.FontFamily=[Windows.Media.FontFamily]::new('Georgia')
    $null=Add-Label 'Реальные задачи и память; просмотр не запускает ни одну модель.' 12 $muted
    $resources=Add-Section 'Нагрузка компьютера' 'Получаем данные…'
    $resources.Foreground=$accentBrush
    $null=Add-Label 'GPU и ОЗУ — общая нагрузка компьютера, не только моделей.' 11 $muted
    $active=Add-Section 'Сейчас выполняется' '—'
    $models=Add-Section 'Загруженные модели Ollama' '—'
    $waiting=Add-Section 'Очередь · по порядку запуска' '—'
    $recent=Add-Section 'Последние задачи' '—'
    if($RenderOnly){
        $resources.Text='GPU: 12% памяти · нагрузка 2%   |   ОЗУ: 41%   |   Очередь: 0'
        $active.Text='Нет активных вычислений';$models.Text='Модели не загружены';$waiting.Text='Очередь пуста';$recent.Text='Чат · Qwen · готово'
        $scroll.Measure([Windows.Size]::new(650,510));$scroll.Arrange([Windows.Rect]::new(0,0,650,510));$scroll.UpdateLayout()
        $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new(650,510,96,96,[Windows.Media.PixelFormats]::Pbgra32)
        $background=[Windows.Controls.Border]::new();$background.Background=$form.Resources['Base'];$dialog.Content=$null;$background.Child=$scroll
        $background.Measure([Windows.Size]::new(650,510));$background.Arrange([Windows.Rect]::new(0,0,650,510));$background.UpdateLayout();$bitmap.Render($background)
        $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
        $outDir=if($PreviewDirectory){$PreviewDirectory}else{$PSScriptRoot};$stream=[IO.File]::Open((Join-Path $outDir 'launcher-preview-activity.png'),[IO.FileMode]::Create)
        try{$encoder.Save($stream)}finally{$stream.Dispose()}
        Write-Output 'Activity view: all five cards rendered without reading key or invoking API.'
        return
    }
    $client=[Net.Http.HttpClient]::new();$client.Timeout=[TimeSpan]::FromSeconds(5)
    $client.DefaultRequestHeaders.Authorization=[Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',[IO.File]::ReadAllText((Join-Path $root 'data\access-token.txt')).Trim())
    $state=@{Task=$null;Next=[DateTime]::MinValue}
    $timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[TimeSpan]::FromMilliseconds(400)
    $summarize={
        param($row)
        $kind=switch($row.kind){'chat'{'Чат'}'agent'{'Агент'}'workflow'{'Аналитика'}'semantic'{'Поиск'}'image'{'Изображение'}'video'{'Видео'}default{[string]$row.kind}}
        $status=switch($row.state){'running'{'выполняется'}'cancelling'{'отменяется'}'queued'{'ожидает'}'done'{'готово'}'error'{'ошибка'}'cancelled'{'отменена'}default{[string]$row.state}}
        $model=if($row.model){[string]$row.model}else{'автовыбор'}
        return "$kind · $model · $status"
    }
    $tick={
        try{
            if($state.Task -and $state.Task.IsCompleted){
                $data=$state.Task.GetAwaiter().GetResult()|ConvertFrom-Json
                $ramPct=if($data.ram.total){[math]::Round(100*$data.ram.used/$data.ram.total)}else{0}
                $gpuPct=if($data.gpu.total){[math]::Round(100*$data.gpu.used/$data.gpu.total)}else{0}
                $resources.Foreground=$accentBrush;$resources.Text="GPU $gpuPct% памяти · нагрузка $($data.gpu.load)%    |    ОЗУ $ramPct%    |    Очередь $(@($data.waiting).Count)"
                $active.Text=if(@($data.active).Count){(@($data.active|ForEach-Object {& $summarize $_}) -join [Environment]::NewLine)}else{'Нет активных вычислений'}
                $models.Text=if(@($data.loaded).Count){(@($data.loaded|ForEach-Object {$pct=if($data.gpu.total){[math]::Round(100*$_.vramBytes/($data.gpu.total*1MB))}else{0};"$($_.name) · веса $([math]::Round($_.weightsBytes/1MB)) МБ · VRAM $pct%"}) -join [Environment]::NewLine)}else{'Модели не загружены'}
                $i=0;$waiting.Text=if(@($data.waiting).Count){(@($data.waiting|ForEach-Object {$i++;"$i. $(& $summarize $_)"}) -join [Environment]::NewLine)}else{'Очередь пуста'}
                $recent.Text=if(@($data.recent).Count){(@($data.recent|ForEach-Object {& $summarize $_}) -join [Environment]::NewLine)}else{'После перезапуска задач ещё нет'}
                $state.Task=$null;$state.Next=[DateTime]::UtcNow.AddSeconds(3)
            }
            if(-not $state.Task -and [DateTime]::UtcNow -ge $state.Next){$state.Task=$client.GetStringAsync($baseUrl+'/v1/activity/snapshot')}
        }catch{$resources.Foreground=$form.Resources['Danger'];$resources.Text='Сервер пока недоступен. Повторяем проверку…';$state.Task=$null;$state.Next=[DateTime]::UtcNow.AddSeconds(3)}
    }.GetNewClosure()
    $timer.add_Tick($tick);$timer.Start()
    try{& $tick;[void]$dialog.ShowDialog()}finally{$timer.Stop();$client.Dispose()}
}

foreach($cardName in @('StudioCard','TextCard','MediaCard')){$card=$form.FindName($cardName);$card.add_MouseLeftButtonUp({Show-ActivityPanel});$card.add_KeyDown({param($sender,$eventArgs)if($eventArgs.Key -eq 'Enter' -or $eventArgs.Key -eq 'Space'){$eventArgs.Handled=$true;Show-ActivityPanel}})}
$start.add_Click({Begin-Start});$stop.add_Click({Begin-Stop});$open.add_Click({Open-Site});$refresh.add_Click({Begin-Operation 'Status'})
$copy.add_Click({Copy-Key});$phone.add_Click({Copy-PhoneAddress});$hide.add_Click({Hide-Panel});$form.FindName('Minimize').add_Click({Minimize-Panel});$form.FindName('Close').add_Click({Close-Panel});$themeButton.add_Click({Apply-Theme $(if($script:theme -eq 'dark'){'light'}else{'dark'}) $true})
$form.FindName('TitleBar').add_MouseLeftButtonDown({param($sender,$eventArgs)if($eventArgs.LeftButton -eq 'Pressed' -and -not ($eventArgs.OriginalSource -is [Windows.Controls.Button])){try{$form.DragMove()}catch{}}})
$form.add_Closing({
    param($sender,$eventArgs)
    if($script:op -and $script:op.Kind -in @('Start','Stop')){
        $eventArgs.Cancel=$true;Set-Note 'Дождитесь завершения запуска или остановки.' -ErrorState;return
    }
    if(-not $script:exitRequested -and -not $LifecycleTest -and [Windows.SystemParameters]::ClientAreaAnimation -and $form.IsVisible -and $form.WindowState -ne 'Minimized'){
        $eventArgs.Cancel=$true;$script:exitRequested=$true
        $hideTimer.Stop();Reset-NeuralField;$shellFrame.IsHitTestVisible=$false
        Start-ShellTransition ([double]$form.Opacity) 0.0 1.0 .985 170;$closeTimer.Start()
        return
    }
    $script:exitRequested=$true;Reset-NeuralField
})
$script:closed=$false
$form.add_Closed({$script:closed=$true;Reset-NeuralField;if(-not $LifecycleTest){[Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvokeShutdown([Windows.Threading.DispatcherPriority]::Background)}})
$script:fieldTimer=[Windows.Threading.DispatcherTimer]::new();$script:fieldTimer.Interval=[TimeSpan]::FromMilliseconds(48)
$script:fieldTimer.add_Tick({try{Step-NeuralField}catch{Reset-NeuralField}})
$hero.add_MouseEnter({
    if([Windows.SystemParameters]::ClientAreaAnimation){$script:fieldHover=$true;$script:fieldTimer.Start()}
})
$hero.add_MouseMove({param($sender,$eventArgs)
    if(-not [Windows.SystemParameters]::ClientAreaAnimation){Reset-NeuralField;return}
    $pos=$eventArgs.GetPosition($hero)
    $script:targetX=[Math]::Min(1.0,[Math]::Max(0.0,$pos.X/[Math]::Max(1,$hero.ActualWidth)))
    $script:targetY=[Math]::Min(1.0,[Math]::Max(0.0,$pos.Y/[Math]::Max(1,$hero.ActualHeight)))
    if(-not $script:fieldHover){$script:fieldHover=$true};if(-not $script:fieldTimer.IsEnabled){$script:fieldTimer.Start()}
})
$hero.add_MouseLeave({$script:fieldHover=$false})
$form.add_IsVisibleChanged({if(-not $form.IsVisible){Reset-NeuralField}})
$form.add_StateChanged({if($form.WindowState -eq 'Minimized'){Reset-NeuralField}})

$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[TimeSpan]::FromMilliseconds(250)
$timer.add_Tick({
    try{
        if($showEvent.WaitOne(0)){Bring-Panel}
        if($script:copiedKey -and [DateTime]::UtcNow -ge $script:copyExpiry){Clear-Key}
        if($script:op){
            $o=$script:op
            if($o.Process.HasExited -and $o.Out.IsCompleted -and $o.Err.IsCompleted){
                $exitCode=$o.Process.ExitCode;$out=$o.Out.Result;$kind=$o.Kind;$o.Process.Dispose();$script:op=$null
                if($kind -eq 'Status'){
                    if($exitCode -eq 0){
                        $rows=($out.Trim()|ConvertFrom-Json)
                        if($rows.Count -ne 3 -or @($rows|Where-Object {$_.name -notin @('Studio','Ollama','ComfyUI') -or $_.state -notin @('owned','offline','foreign')}).Count){throw 'Неверный ответ проверки'}
                        $script:services=$rows;Paint-Status
                        if($script:transitionKind){
                            $desired=if($script:transitionKind -eq 'Start'){'owned'}else{'offline'}
                            $remaining=@($rows|Where-Object { $_.state -ne $desired -and -not ($script:transitionKind -eq "Start" -and $_.name -in @("ComfyUI","Ollama") -and $_.state -eq "offline") }).Count
                            if(-not $remaining -or (Has-State foreign) -or [DateTime]::UtcNow -gt $script:transitionUntil){
                                if($remaining){Set-Note 'Не все движки достигли нужного состояния. Проверьте карточки и журналы.' -ErrorState}
                                $script:transitionKind=$null;Set-BusyIndicator $false
                            }else{
                                $overall.Text=if($script:transitionKind -eq 'Start'){'Запуск сервисов…'}else{'Остановка сервисов…'};$heroDot.Fill=$accent
                                $detail.Text='Ожидаю завершения. Команда занята.'
                            }
                        }
                    }else{throw 'Проверка сервисов не завершена'}
                }else{
                    if($exitCode -eq 0){Set-Note $(if($kind -eq 'Start'){'Команда запуска завершена. Проверяю состояние.'}else{'Проверенные локальные сервисы остановлены.'})}else{Set-Note 'Команда не завершена. Проверьте статус и журналы.' -ErrorState}
                    if($exitCode -ne 0){$script:transitionKind=$null;Set-BusyIndicator $false}
                    Begin-Operation 'Status'
                }
                Update-Buttons
            }elseif(([DateTime]::UtcNow-$o.Started).TotalSeconds -gt 80){Set-Note 'Сценарий ещё выполняется; повторная команда заблокирована.' -ErrorState}
        }elseif(([DateTime]::UtcNow-$script:lastRefresh).TotalSeconds -ge $(if($script:transitionKind){3}elseif($form.IsVisible){12}else{30})){Begin-Operation 'Status'}
    }catch{
        $script:services=@();$script:transitionKind=$null;Set-BusyIndicator $false;$overall.Text='Статус недоступен';$heroDot.Fill=$red;$detail.Text='Обновите статус; управление временно отключено.';$hero.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,'ErrorEdge');Set-Note 'Не удалось проверить службы. Нажмите «Обновить статус».' -ErrorState
        foreach($l in $values.Values){$l.Text='Не проверен';$l.Foreground=$muted};foreach($dot in $dots.Values){$dot.Fill=$muted};Update-Buttons
        try{Add-Content -LiteralPath $logPath -Value (('{0:u} {1} {2}' -f [DateTime]::UtcNow,$_.Exception.GetType().Name,$_.ScriptStackTrace))}catch{}
    }
})
Update-Buttons
$script:firstFrame=$true
$form.add_ContentRendered({
    if($script:firstFrame){
        $script:firstFrame=$false
        if(-not $LifecycleTest -and [Windows.SystemParameters]::ClientAreaAnimation){Start-ShellTransition 0 1 .985 1 230}
    }
})
if($LifecycleTest){
    # Native WPF lifecycle tests use the same event handlers but never expose a visible test window.
    function Pump-UI([int]$ms){$frame=[Windows.Threading.DispatcherFrame]::new();$once=[Windows.Threading.DispatcherTimer]::new();$once.Interval=[TimeSpan]::FromMilliseconds($ms);$once.add_Tick({$once.Stop();$frame.Continue=$false}.GetNewClosure());$once.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
    try{
        if(-not $form.ShowInTaskbar){throw 'Taskbar visibility must be enabled for production'}
        $form.ShowInTaskbar=$false;$form.ShowActivated=$false;$form.Opacity=0;$form.Show();Pump-UI 100
        Minimize-Panel;Pump-UI 100
        if($form.WindowState -ne 'Minimized' -or -not $form.IsVisible){throw 'Minimize must not hide window'}
        Bring-Panel;Pump-UI 100
        if($form.WindowState -ne 'Normal' -or -not $form.IsVisible){throw 'Restore failed'}
        Hide-Panel;Pump-UI 100
        if($form.IsVisible){throw 'Explicit tray hide failed'}
        Bring-Panel;Pump-UI 100
        if(-not $form.IsVisible -or $form.WindowState -ne 'Normal'){throw 'Tray/shortcut restore failed'}
        if($RenderPreview){Show-ActivityPanel -RenderOnly}
        $motion=[Windows.SystemParameters]::ClientAreaAnimation
        if($motion){
            # Test animation primitives directly on an off-screen visual, not an actual visible user window.
            $animated=[Windows.Media.ScaleTransform]::new(1.0,1.0)
            $anim=[Windows.Media.Animation.DoubleAnimation]::new(.985,1.0,[Windows.Duration]::new([TimeSpan]::FromMilliseconds(150)))
            $anim.FillBehavior='Stop';$animated.BeginAnimation([Windows.Media.ScaleTransform]::ScaleXProperty,$anim)
            Pump-UI 200
            if([Math]::Abs($animated.ScaleX-1.0) -gt .005){throw 'Finite animation failed to settle'}
            Write-Output 'Finite WPF transition: animation settles at target.'
        }
        Close-Panel;Pump-UI 100
        if(-not $script:closed -or $form.IsVisible){throw 'Close failed'}
        Write-Output 'Native WPF lifecycle: minimize/restore, tray hide/restore, close passed.'
    }finally{Clear-Key;$timer.Stop();$hideTimer.Stop();$closeTimer.Stop();Reset-NeuralField;$tray.Visible=$false;$tray.Dispose();$menu.Dispose();$icon.Dispose();$showEvent.Dispose();$mutex.Dispose()}
    exit 0
}
# Set opacity before the HWND becomes visible: avoids a fully rendered frame flashing
# before the intended opening transition starts.
$form.Opacity=if([Windows.SystemParameters]::ClientAreaAnimation){0}else{1}
$timer.Start();$form.Show();Begin-Operation 'Status'
try{[Windows.Threading.Dispatcher]::Run()}
finally{Clear-Key;$timer.Stop();$hideTimer.Stop();$closeTimer.Stop();Reset-NeuralField;$tray.Visible=$false;$tray.Dispose();$menu.Dispose();$icon.Dispose();$showEvent.Dispose();$mutex.Dispose()}
