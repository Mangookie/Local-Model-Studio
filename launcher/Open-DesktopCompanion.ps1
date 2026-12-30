param([switch]$SelfTest,[switch]$ApiFixture,[ValidateRange(1,65535)][int]$Port=8787,[string]$PreviewPath='')
$ErrorActionPreference='Stop'
if($ApiFixture-and (!$SelfTest-or $Port-eq 8787)){throw 'Synthetic API fixture requires explicit non-production port and SelfTest.'}
if([Threading.Thread]::CurrentThread.ApartmentState-ne 'STA'){throw 'Use Windows PowerShell -STA.'}
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.Windows.Forms,System.Drawing,System.Net.Http
$script:base="http://127.0.0.1:$Port";$script:key=$null;$script:connected=$false;$script:paused=$false;$script:closing=$false;$script:pending=$null;$script:job=$null;$script:next=[datetime]::MinValue;$script:deadline=[datetime]::MinValue;$script:name='Помощник';$script:drag=$null
$handler=[System.Net.Http.HttpClientHandler]::new();$handler.AllowAutoRedirect=$false;$handler.UseProxy=$false
$script:client=[System.Net.Http.HttpClient]::new($handler);$script:client.Timeout=[TimeSpan]::FromSeconds(15);$script:client.MaxResponseContentBufferSize=3500000
$converter=[Windows.Media.BrushConverter]::new()
function Brush($v){$converter.ConvertFromString([string]$v)}
# Exact idle pixel geometry from Studio's built-in fox. Other built-ins use their own palettes and shapes.
$fox=@(
 '2,1,1,6,ink','3,2,1,5,ink','4,3,2,5,ink','10,3,2,5,ink','12,2,1,5,ink','13,1,1,6,ink','3,3,1,5,base','4,4,2,4,accent','10,4,2,4,accent','12,3,1,5,base',
 '5,5,6,1,ink','3,6,10,2,ink','2,8,12,3,ink','3,11,10,1,ink','5,12,6,1,ink','7,13,2,1,ink','4,7,8,1,light','3,8,10,3,base','4,10,3,2,cream','9,10,3,2,cream','6,11,4,2,cream','7,12,2,1,ink','4,5,1,2,base','11,5,1,2,base','1,11,2,1,shade','13,11,2,1,shade','5,8,1,2,ink','10,8,1,2,ink')
$palettes=@{
 pixelFox=@{ink='#4b2d2b';base='#df905d';light='#ffd2a0';shade='#ad563d';accent='#9a574c';cream='#fff0df'};
 pixelCat=@{ink='#37304d';base='#a69bd5';light='#d7d0f0';shade='#6b5c9b';accent='#e9a6b6';cream='#d7d0f0'};
 pixelBot=@{ink='#25494b';base='#83b9b1';light='#c8f1e2';shade='#548e88';accent='#f2ce86';cream='#263d49'};
 pixelSlime=@{ink='#28513f';base='#83c8a4';light='#c7f7d8';shade='#4e9c78';accent='#f2d594';cream='#c7f7d8'};
 pixelGhost=@{ink='#55516a';base='#d6d5ed';light='#f7f4ff';shade='#a8a2c6';accent='#eeb7d2';cream='#f7f4ff'}
}
$geometry=@{pixelFox=$fox
 pixelCat=@('2,2,2,5,ink','4,3,2,5,ink','10,3,2,5,ink','12,2,2,5,ink','2,3,2,4,base','4,4,2,3,accent','10,4,2,3,accent','12,3,2,4,base','3,6,10,1,ink','2,7,12,5,ink','3,12,10,2,ink','4,7,8,1,light','3,8,10,4,base','4,12,8,1,shade','3,13,3,1,shade','10,13,3,1,shade','7,10,2,1,accent','5,11,6,1,light','1,9,2,1,light','13,10,2,1,light','5,9,1,2,ink','10,9,1,2,ink')
 pixelBot=@('7,1,2,2,ink','7,1,1,1,accent','7,3,2,1,light','4,4,8,1,ink','3,5,10,8,ink','2,7,2,4,shade','12,7,2,4,shade','4,5,8,1,light','4,6,8,6,base','5,7,6,4,cream','5,11,6,1,shade','5,13,2,1,ink','9,13,2,1,ink','7,12,2,1,accent','4,6,1,1,accent','6,8,1,2,light','9,8,1,2,light')
 pixelSlime=@('6,4,4,1,ink','4,5,8,1,ink','3,6,10,1,ink','2,7,12,6,ink','3,13,10,1,ink','6,5,4,1,light','4,6,8,1,base','3,7,10,5,base','4,12,8,1,shade','4,7,2,2,light','7,11,2,1,ink','3,10,2,1,accent','11,10,2,1,accent','7,2,2,1,light','5,9,1,2,ink','10,9,1,2,ink')
 pixelGhost=@('6,2,4,1,ink','4,3,8,1,ink','3,4,10,1,ink','2,5,12,7,ink','2,12,3,2,ink','6,12,4,2,ink','11,12,3,2,ink','4,4,8,1,light','3,5,10,7,base','3,12,2,1,shade','6,12,4,1,base','11,12,2,1,shade','4,10,2,1,accent','10,10,2,1,accent','7,10,2,1,ink','5,7,2,2,ink','9,7,2,2,ink')
}
$avatar=New-Object Windows.Window;$avatar.Title='Local AI Studio — Desktop companion';$avatar.WindowStyle='None';$avatar.ResizeMode='NoResize';$avatar.AllowsTransparency=$true;$avatar.Background=Brush '#00000000';$avatar.Topmost=$true;$avatar.ShowInTaskbar=$false;$avatar.Width=88;$avatar.Height=88;$avatar.ShowActivated=$false;$avatar.WindowStartupLocation='Manual'
$grid=New-Object Windows.Controls.Grid;$grid.Background=Brush '#01000000'
$halo=New-Object Windows.Controls.Border;$halo.CornerRadius=[Windows.CornerRadius]::new(44);$halo.Margin=[Windows.Thickness]::new(4);$halo.IsHitTestVisible=$false
$art=New-Object Windows.Controls.Viewbox;$art.Margin=[Windows.Thickness]::new(10);$art.IsHitTestVisible=$false
$transform=New-Object Windows.Media.TranslateTransform;$art.RenderTransform=$transform
$dot=New-Object Windows.Shapes.Ellipse;$dot.Width=8;$dot.Height=8;$dot.Fill=Brush '#D8AA8E';$dot.HorizontalAlignment='Right';$dot.VerticalAlignment='Top';$dot.Margin=[Windows.Thickness]::new(0,12,12,0);$dot.IsHitTestVisible=$false
[void]$grid.Children.Add($halo);[void]$grid.Children.Add($art);[void]$grid.Children.Add($dot);$avatar.Content=$grid
function Set-Art([string]$kind='pixelFox',[string]$uri='',[int]$size=76){
 $canvas=New-Object Windows.Controls.Canvas;$canvas.Width=64;$canvas.Height=64;$canvas.SnapsToDevicePixels=$true
 if($geometry.ContainsKey($kind)){foreach($s in $geometry[$kind]){$a=$s.Split(',');$r=New-Object Windows.Shapes.Rectangle;$r.Width=[int]$a[2]*4;$r.Height=[int]$a[3]*4;$r.Fill=Brush $palettes[$kind][$a[4]];[Windows.Controls.Canvas]::SetLeft($r,[int]$a[0]*4);[Windows.Controls.Canvas]::SetTop($r,[int]$a[1]*4);[void]$canvas.Children.Add($r)}}
 else{
  $co=@{orbit='#F8BF9C';lumen='#ACC BBD'.Replace(' ','');crystal='#C6A9DC';spark='#EFC66C'};if(!$co.ContainsKey($kind)){return (Set-Art 'pixelFox' $uri $size)}
  $ring=New-Object Windows.Shapes.Ellipse;$ring.Width=52;$ring.Height=52;$ring.Stroke=Brush $co[$kind];$ring.StrokeThickness=1.5;[Windows.Controls.Canvas]::SetLeft($ring,6);[Windows.Controls.Canvas]::SetTop($ring,6);[void]$canvas.Children.Add($ring)
  if($kind-in @('crystal','spark')){$core=New-Object Windows.Shapes.Polygon;$pts=if($kind-eq 'crystal'){@('32,10','52,22','49,47','32,54','15,47','12,22')}else{@('32,8','39,24','56,32','39,40','32,56','24,40','8,32','24,24')};foreach($pt in $pts){$xy=$pt.Split(',');$core.Points.Add([Windows.Point]::new([double]$xy[0],[double]$xy[1]))}}else{$core=if($kind-eq 'lumen'){New-Object Windows.Shapes.Rectangle}else{New-Object Windows.Shapes.Ellipse};$core.Width=35;$core.Height=35;[Windows.Controls.Canvas]::SetLeft($core,14.5);[Windows.Controls.Canvas]::SetTop($core,14.5);if($kind-eq 'lumen'){$core.RadiusX=11;$core.RadiusY=11}}
  $core.Fill=Brush $co[$kind];[void]$canvas.Children.Add($core);foreach($x in @(24,36)){$e=New-Object Windows.Shapes.Ellipse;$e.Width=4;$e.Height=7;$e.Fill=Brush '#30252A';[Windows.Controls.Canvas]::SetLeft($e,$x);[Windows.Controls.Canvas]::SetTop($e,28);[void]$canvas.Children.Add($e)}
 }
 $art.Child=$canvas;$avatar.Width=[Math]::Max(64,[Math]::Min(124,$size+12));$avatar.Height=$avatar.Width
 if($uri){if($uri.Length-gt 2800000-or $uri-notmatch '^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$'){return $false};try{$bytes=[Convert]::FromBase64String($Matches[2]);if($bytes.Length-gt 2097152){throw 'size'};$stream=[IO.MemoryStream]::new($bytes);try{$bitmap=[Windows.Media.Imaging.BitmapImage]::new();$bitmap.BeginInit();$bitmap.StreamSource=$stream;$bitmap.CacheOption='OnLoad';$bitmap.DecodePixelWidth=128;$bitmap.EndInit();$bitmap.Freeze()}finally{$stream.Dispose()};$image=New-Object Windows.Controls.Image;$image.Source=$bitmap;$image.Width=64;$image.Height=64;$art.Child=$image;return $true}catch{return $false}}
 return $true
}
[void](Set-Art)
$bob=New-Object Windows.Media.Animation.DoubleAnimation;$bob.From=-2;$bob.To=2;$bob.Duration=[Windows.Duration]::new([TimeSpan]::FromMilliseconds(1800));$bob.AutoReverse=$true;$bob.RepeatBehavior=[Windows.Media.Animation.RepeatBehavior]::Forever
function Motion{if($script:paused-or !$avatar.IsVisible){$transform.BeginAnimation([Windows.Media.TranslateTransform]::YProperty,$null);$transform.Y=0}else{$transform.BeginAnimation([Windows.Media.TranslateTransform]::YProperty,$bob)}}
function Halo([bool]$visible){$halo.Background=if($visible){Brush '#20D8AA8E'}else{Brush '#00D8AA8E'};$halo.BorderBrush=if($visible){Brush '#70D8AA8E'}else{Brush '#00D8AA8E'};$halo.BorderThickness=[Windows.Thickness]::new(1)}
$xaml=@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" Title="Local AI Studio · Desktop companion" Width="390" Height="490" MinWidth="320" MinHeight="390" WindowStyle="ToolWindow" ResizeMode="CanResizeWithGrip" ShowInTaskbar="False" Topmost="True" Background="#2A231F" Foreground="#F6E8DF" FontFamily="Segoe UI" FontSize="13">
<Window.Resources><Style TargetType="Button"><Setter Property="Background" Value="#3A2E28"/><Setter Property="Foreground" Value="#F6E8DF"/><Setter Property="BorderBrush" Value="#6A5041"/><Setter Property="Padding" Value="10,7"/><Setter Property="Margin" Value="0,0,6,0"/><Setter Property="MinHeight" Value="32"/><Setter Property="Cursor" Value="Hand"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button"><Border x:Name="b" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="1" CornerRadius="8" Padding="{TemplateBinding Padding}"><ContentPresenter HorizontalAlignment="Center"/></Border><ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Background" Value="#604337"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter TargetName="b" Property="Opacity" Value=".45"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter></Style><Style TargetType="TextBox"><Setter Property="Background" Value="#211B18"/><Setter Property="Foreground" Value="#F6E8DF"/><Setter Property="BorderBrush" Value="#6A5041"/><Setter Property="Padding" Value="8"/><Setter Property="CaretBrush" Value="#F6E8DF"/></Style><Style TargetType="PasswordBox"><Setter Property="Background" Value="#211B18"/><Setter Property="Foreground" Value="#F6E8DF"/><Setter Property="BorderBrush" Value="#6A5041"/><Setter Property="Padding" Value="8"/></Style></Window.Resources>
<Grid Margin="14"><Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/><RowDefinition Height="*"/><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
<StackPanel><TextBlock Name="TitleText" Text="Локальный помощник" FontSize="21" FontWeight="SemiBold"/><TextBlock Name="Status" Text="Не подключён. Аватар работает автономно." TextWrapping="Wrap" Foreground="#D8AA8E" Margin="0,4,0,10"/></StackPanel>
<StackPanel Name="ConnectPanel" Grid.Row="1" Margin="0,0,0,8"><TextBlock Text="Ключ «Помощник браузера» из раздела Устройства. Хранится только в памяти этого окна." TextWrapping="Wrap" Foreground="#BDA99F" FontSize="11"/><Grid Margin="0,6,0,0"><Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions><PasswordBox Name="KeyBox" MinHeight="32"/><Button Name="Connect" Grid.Column="1" Margin="6,0,0,0" Content="Подключить"/></Grid></StackPanel>
<TextBox Name="History" Grid.Row="2" IsReadOnly="True" TextWrapping="Wrap" AcceptsReturn="True" VerticalScrollBarVisibility="Auto" Text="Диалог текущего сеанса. Для полной истории откройте Studio." Margin="0,0,0,8"/>
<TextBox Name="Prompt" Grid.Row="3" MinHeight="66" MaxHeight="110" TextWrapping="Wrap" AcceptsReturn="True" VerticalScrollBarVisibility="Auto" Margin="0,0,0,8"/>
<Grid Grid.Row="4"><Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="Auto"/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions><StackPanel Orientation="Horizontal"><Button Name="OpenStudio" Content="Studio"/><Button Name="Disconnect" Content="Отключить" IsEnabled="False"/></StackPanel><Button Name="Cancel" Grid.Column="1" Content="Стоп" IsEnabled="False"/><Button Name="Send" Grid.Column="2" Content="Отправить" Margin="0" Background="#8A5E49" IsEnabled="False"/></Grid>
</Grid></Window>
'@
$reader=[Xml.XmlReader]::Create([IO.StringReader]::new($xaml));try{$panel=[Windows.Markup.XamlReader]::Load($reader)}finally{$reader.Dispose()}
$title=$panel.FindName('TitleText');$status=$panel.FindName('Status');$keyBox=$panel.FindName('KeyBox');$connect=$panel.FindName('Connect');$connectPanel=$panel.FindName('ConnectPanel');$history=$panel.FindName('History');$prompt=$panel.FindName('Prompt');$send=$panel.FindName('Send');$cancel=$panel.FindName('Cancel');$disconnect=$panel.FindName('Disconnect');$open=$panel.FindName('OpenStudio')
$timer=New-Object Windows.Threading.DispatcherTimer;$timer.Interval=[TimeSpan]::FromMilliseconds(120)
function Buttons{$busy=($null-ne $script:pending-or $null-ne $script:job);$connect.IsEnabled=!$busy;$send.IsEnabled=$script:connected-and !$busy;$cancel.IsEnabled=$null-ne $script:job;$disconnect.IsEnabled=$script:connected;$dot.Fill=if($busy){Brush '#EFC66C'}elseif($script:connected){Brush '#86C2A8'}else{Brush '#D8AA8E'}}
function Say($v){$status.Text=$v}
function Add-ChatLine($who,$text){if($history.Text.StartsWith('Диалог текущего')){$history.Clear()};if($history.Text.Length-gt 20000){$history.Text=$history.Text.Substring($history.Text.Length-15000)};$history.AppendText("$who"+[Environment]::NewLine+$text+[Environment]::NewLine+[Environment]::NewLine);$history.ScrollToEnd()}
function OpenStudio{if(!$SelfTest){Start-Process $script:base|Out-Null}}
function Request($method,$route,$body,$tag){
 if($script:pending-or !$script:key-or $route-notmatch '^/v1/browser-companion/(status|send|jobs/[0-9a-fA-F-]{36})$'){throw 'Invalid companion request'}
 $req=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::new($method),$script:base+$route);$req.Headers.Authorization=[System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$script:key)
 if($null-ne $body){$req.Content=[System.Net.Http.StringContent]::new((ConvertTo-Json -InputObject $body -Depth 4 -Compress),[Text.Encoding]::UTF8,'application/json')}
 $cts=[Threading.CancellationTokenSource]::new();$script:pending=@{Request=$req;Task=$script:client.SendAsync($req,[System.Net.Http.HttpCompletionOption]::ResponseContentRead,$cts.Token);Cancellation=$cts;Tag=$tag};$timer.Start();Buttons
}
function Clear-Pending{if($script:pending){$p=$script:pending;$script:pending=$null;try{$p.Cancellation.Cancel()}catch{};if($p.Task.Status-eq [Threading.Tasks.TaskStatus]::RanToCompletion){try{$p.Task.Result.Dispose()}catch{}};$p.Request.Dispose();$p.Cancellation.Dispose()}}
function CancelJob{if(!$script:job){return};$id=$script:job;$script:job=$null;Clear-Pending;if($script:key){try{Request 'DELETE' "/v1/browser-companion/jobs/$id" $null 'cancel'}catch{}};Say 'Остановка запрошена.';Buttons}
function CancelJobOnClose{if(!$script:job){Clear-Pending;return};$id=$script:job;$script:job=$null;Clear-Pending;if($script:key){$r=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Delete,$script:base+"/v1/browser-companion/jobs/$id");$r.Headers.Authorization=[System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$script:key);$cts=[Threading.CancellationTokenSource]::new(1800);try{$res=$script:client.SendAsync($r,$cts.Token).GetAwaiter().GetResult();$res.Dispose()}catch{}finally{$cts.Dispose();$r.Dispose()}}}
function DisconnectSession{CancelJobOnClose;Clear-Pending;$timer.Stop();$script:key=$null;$script:connected=$false;$keyBox.Clear();$connectPanel.Visibility='Visible';$title.Text='Локальный помощник';$history.Text='Диалог текущего сеанса. Для полной истории откройте Studio.';[void](Set-Art);Say 'Отключён. Ключ удалён из памяти окна.';Buttons}
function Result($tag,$data){
 switch($tag){
 'status'{if(!$data.ok-or !$data.capabilities.text){throw 'Invalid status'};$script:connected=$true;$connectPanel.Visibility='Collapsed';$script:name=if($data.displayName){[string]$data.displayName}else{'Помощник'};$title.Text=$script:name.Substring(0,[Math]::Min(70,$script:name.Length));$kind=if($data.profile.builtin){[string]$data.profile.builtin}else{'pixelFox'};$size=if($data.profile.size){[int]$data.profile.size}else{76};$shown=Set-Art $kind ([string]$data.avatar) $size;Say ('Подключён · '+[string]$data.model+$(if(!$shown){' · формат аватара не поддержан Windows, показан встроенный образ.'}))}
 'send'{$id=[string]$data.job.id;if($id-notmatch '^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'){throw 'Invalid job'};$script:job=$id;$script:deadline=[datetime]::UtcNow.AddMinutes(2);$script:next=[datetime]::UtcNow;Say 'Помощник готовит ответ…'}
 'poll'{if([string]$data.id-ne $script:job){throw 'Wrong job'};if($data.state-eq 'done'){$script:job=$null;$reply=[string]$data.result.text;if(!$reply.Trim()){$reply='Ответ пуст.'};Add-ChatLine $script:name $reply.Substring(0,[Math]::Min(10000,$reply.Length));Say 'Готово.'}elseif($data.state-in @('queued','running','cancelling')){$script:next=[datetime]::UtcNow.AddMilliseconds(850)}else{$script:job=$null;Say 'Задание не завершилось. Откройте Studio.'}}
 'cancel'{Say 'Задание остановлено или уже завершено.'}
 }
}
$timer.Add_Tick({
 if($script:closing){$timer.Stop();return}
 if($script:pending-and $script:pending.Task.IsCompleted){$p=$script:pending;$script:pending=$null;$response=$null;try{$response=$p.Task.GetAwaiter().GetResult();if(!$response.IsSuccessStatusCode){throw 'HTTP error'};$raw=$response.Content.ReadAsStringAsync().GetAwaiter().GetResult();if($raw.Length-gt 3200000){throw 'Too large'};Result $p.Tag (ConvertFrom-Json $raw)}catch{if($p.Tag-eq 'status'){$script:key=$null;$script:connected=$false;$connectPanel.Visibility='Visible';Say 'Проверьте запущенную Studio и ключ помощника.'}else{$script:job=$null;Say 'Запрос не выполнен. Проверьте Studio.'}}finally{if($response){$response.Dispose()};$p.Request.Dispose();$p.Cancellation.Dispose();Buttons}}
 if(!$script:pending-and $script:job){if([datetime]::UtcNow-gt $script:deadline){CancelJob;Say 'Время ожидания истекло.'}elseif([datetime]::UtcNow-ge $script:next){try{Request 'GET' "/v1/browser-companion/jobs/$($script:job)" $null 'poll'}catch{$script:job=$null;Say 'Не удалось получить ответ.'}}}
 if(!$script:pending-and !$script:job){$timer.Stop();Buttons}
})
$connect.Add_Click({if($script:pending){return};$entered=$keyBox.Password.Trim();$keyBox.Clear();if(!$entered-or $entered.Length-gt 512){Say 'Введите ключ помощника.';return};$script:key=$entered;Say 'Подключение…';try{Request 'GET' '/v1/browser-companion/status' $null 'status'}catch{$script:key=$null;Say 'Не удалось подключиться.'}})
$send.Add_Click({if(!$script:connected-or $script:pending-or $script:job){return};$text=$prompt.Text.Trim();if(!$text-or $text.Length-gt 3600){Say 'Введите от 1 до 3600 символов.';return};Add-ChatLine 'Вы' $text;$prompt.Clear();try{Request 'POST' '/v1/browser-companion/send' @{clientRequestId=[guid]::NewGuid().ToString();text=$text} 'send';Say 'Отправляем запрос…'}catch{Say 'Не удалось отправить запрос.'}})
$cancel.Add_Click({CancelJob});$disconnect.Add_Click({DisconnectSession});$open.Add_Click({OpenStudio})
function PositionPanel{$work=[Windows.SystemParameters]::WorkArea;$panel.Left=[Math]::Max($work.Left+8,[Math]::Min($work.Right-$panel.Width-8,$avatar.Left+$avatar.Width+10));if($panel.Left-lt $avatar.Left+$avatar.Width-and $avatar.Left-$panel.Width-10-ge $work.Left){$panel.Left=$avatar.Left-$panel.Width-10};$panel.Top=[Math]::Max($work.Top+8,[Math]::Min($work.Bottom-$panel.Height-8,$avatar.Top-20))}
function TogglePanel{if($panel.IsVisible){$panel.Hide();CancelJob}else{PositionPanel;$panel.Show();$panel.Activate()}}
$panel.Add_Closing({param($sender,$eventArgs)if(!$script:closing){$eventArgs.Cancel=$true;$panel.Hide();CancelJob}})
$avatar.Add_MouseEnter({Halo $true});$avatar.Add_MouseLeave({Halo $false})
$avatar.Add_MouseLeftButtonDown({param($sender,$e)$script:drag=$e.GetPosition($avatar);Halo $true})
$avatar.Add_MouseMove({param($sender,$e)if($script:drag-and $e.LeftButton-eq [Windows.Input.MouseButtonState]::Pressed){$point=$e.GetPosition($avatar);if([Math]::Abs($point.X-$script:drag.X)-gt 5-or [Math]::Abs($point.Y-$script:drag.Y)-gt 5){$script:drag=$null;try{$avatar.DragMove()}catch{};if($panel.IsVisible){PositionPanel}}}})
$avatar.Add_MouseLeftButtonUp({if($script:drag){TogglePanel};$script:drag=$null})
function PauseMotion{$script:paused=!$script:paused;Motion;$pauseItem.Header=if($script:paused){'Возобновить анимацию'}else{'Пауза анимации'};$trayPause.Text=$pauseItem.Header}
function HideAvatar{$panel.Hide();CancelJob;$avatar.Hide();Motion}
function ShowAvatar{$avatar.Show();Motion}
$menu=New-Object Windows.Controls.ContextMenu
function Item($caption,[scriptblock]$action){$m=New-Object Windows.Controls.MenuItem;$m.Header=$caption;$m.Add_Click($action);[void]$menu.Items.Add($m);return $m}
[void](Item 'Мини-диалог' {TogglePanel});[void](Item 'Открыть Studio' {OpenStudio});$pauseItem=Item 'Пауза анимации' {PauseMotion};[void](Item 'Скрыть в трей' {HideAvatar});[void](Item 'Закрыть' {$avatar.Close()});$avatar.ContextMenu=$menu
$tray=New-Object Windows.Forms.NotifyIcon;$tray.Text='Local AI Studio — Desktop companion';$tray.Icon=[Drawing.SystemIcons]::Information
$trayMenu=New-Object Windows.Forms.ContextMenuStrip;[void]$trayMenu.Items.Add('Показать аватар',$null,{ShowAvatar});[void]$trayMenu.Items.Add('Мини-диалог',$null,{ShowAvatar;TogglePanel});[void]$trayMenu.Items.Add('Открыть Studio',$null,{OpenStudio});$trayPause=$trayMenu.Items.Add('Пауза анимации',$null,{PauseMotion});[void]$trayMenu.Items.Add('Закрыть',$null,{$avatar.Close()});$tray.ContextMenuStrip=$trayMenu;$tray.Add_DoubleClick({ShowAvatar})
$avatar.Add_Closed({$script:closing=$true;CancelJobOnClose;Clear-Pending;$timer.Stop();$script:key=$null;$keyBox.Clear();$tray.Visible=$false;$tray.Dispose();$trayMenu.Dispose();$panel.Close();$script:client.Dispose();[Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvokeShutdown([Windows.Threading.DispatcherPriority]::Background)})
Buttons
if($SelfTest){
 $results=@{};foreach($k in @('pixelFox','pixelCat','pixelBot','pixelSlime','pixelGhost','orbit','lumen','crystal','spark')){[void](Set-Art $k);$results[$k]=$art.Child.Children.Count;if($results[$k]-lt 2){throw "Missing art $k"}}
 [void](Set-Art);$grid.Measure([Windows.Size]::new(88,88));$grid.Arrange([Windows.Rect]::new(0,0,88,88));$grid.UpdateLayout()
 if($PreviewPath){$full=[IO.Path]::GetFullPath($PreviewPath);$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\logs'));if(!$full.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)-or [IO.Path]::GetExtension($full)-ne '.png'){throw 'Preview must be inside project logs.'};[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($full))|Out-Null;$bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new(88,88,96,96,[Windows.Media.PixelFormats]::Pbgra32);$bitmap.Render($grid);$encoder=New-Object Windows.Media.Imaging.PngBitmapEncoder;$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap));$out=[IO.File]::Open($full,[IO.FileMode]::Create);try{$encoder.Save($out)}finally{$out.Dispose()}}
 if($script:key-or $tray.Visible-or $avatar.IsVisible-or $panel.IsVisible-or $send.IsEnabled){throw 'Unsafe defaults'}
 Result 'status' ([pscustomobject]@{ok=$true;displayName='Fixture Fox';model='fixture';capabilities=[pscustomobject]@{text=$true};profile=[pscustomobject]@{builtin='pixelFox';size=76};avatar=''})
 if(!$script:connected-or $title.Text-ne 'Fixture Fox'){throw 'Status handling failure'}
 Result 'send' ([pscustomobject]@{job=[pscustomobject]@{id='11111111-2222-4333-8444-555555555555';state='queued'}})
 Result 'poll' ([pscustomobject]@{id='11111111-2222-4333-8444-555555555555';state='done';result=[pscustomobject]@{text='Synthetic reply'}})
 if(!$history.Text.Contains('Synthetic reply')-or $script:job){throw 'Result handling failure'}
 DisconnectSession;if($script:key-or $script:connected-or $history.Text.Contains('Synthetic reply')){throw 'Disconnect failure'}
 if($ApiFixture){
  function Pump-Until([scriptblock]$condition){$frame=[Windows.Threading.DispatcherFrame]::new();$limit=[datetime]::UtcNow.AddSeconds(12);$waiter=New-Object Windows.Threading.DispatcherTimer;$waiter.Interval=[TimeSpan]::FromMilliseconds(75);$waiter.Add_Tick({if((& $condition)-or [datetime]::UtcNow-ge $limit){$frame.Continue=$false;$waiter.Stop()}});$waiter.Start();[Windows.Threading.Dispatcher]::PushFrame($frame);if(!(& $condition)){throw 'Synthetic HTTP fixture timeout'}}
  $script:key='fixture-native-only';Request 'GET' '/v1/browser-companion/status' $null 'status';Pump-Until {$script:connected}
  Request 'POST' '/v1/browser-companion/send' @{clientRequestId=[guid]::NewGuid().ToString();text='Synthetic desktop message'} 'send';Pump-Until {$history.Text.Contains('Synthetic HTTP reply')}
  DisconnectSession;if($script:key-or $script:connected){throw 'HTTP fixture disconnect failed'}
 }
 $tray.Dispose();$trayMenu.Dispose();$script:client.Dispose();$script:closing=$true;$panel.Close()
 [pscustomobject]@{passed=$true;builtins=$results;offlineDefault=$true;syntheticStatus=$true;syntheticReply=$true;syntheticHttp=[bool]$ApiFixture;keyPersisted=$false;capture=$false;preview=$PreviewPath}|ConvertTo-Json -Depth 5 -Compress
 return
}
$created=$false;$mutex=[Threading.Mutex]::new($true,'Local\LocalAIStudio.DesktopCompanion.v1',[ref]$created)
if(!$created){$mutex.Dispose();return}
try{$work=[Windows.SystemParameters]::WorkArea;$avatar.Left=$work.Right-$avatar.Width-30;$avatar.Top=$work.Bottom-$avatar.Height-60;$tray.Visible=$true;$avatar.Show();Motion;[Windows.Threading.Dispatcher]::Run()}finally{try{$mutex.ReleaseMutex()}catch{};$mutex.Dispose()}
