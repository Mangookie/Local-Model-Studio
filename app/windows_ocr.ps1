$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.Encoding]::ASCII
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.DataWriter,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetGenericArguments().Length -eq 1}|Select-Object -First 1
function Await($operation,[type]$resultType){
  $task=$asTask.MakeGenericMethod($resultType).Invoke($null,@($operation))
  if(!$task.Wait(20000)){throw 'WinRT OCR operation timed out'}
  return $task.Result
}
$encoded=[Console]::In.ReadToEnd()
if($encoded.Length -gt 40MB){throw 'Image input too large'}
$bytes=[Convert]::FromBase64String($encoded)
$stream=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
$writer=[Windows.Storage.Streams.DataWriter]::new($stream)
$bitmap=$null
try {
  $writer.WriteBytes($bytes)
  $null=Await ($writer.StoreAsync()) ([uint32])
  $null=$writer.DetachStream()
  $stream.Seek(0)
  $decoder=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  if($decoder.PixelWidth -gt [Windows.Media.Ocr.OcrEngine]::MaxImageDimension -or $decoder.PixelHeight -gt [Windows.Media.Ocr.OcrEngine]::MaxImageDimension){throw 'Image exceeds OCR size'}
  $bitmap=Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $ru=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ru'))
  $en=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))
  if(!$ru -or !$en){throw 'Windows OCR Russian/English recognizers unavailable'}
  $r=Await ($ru.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $e=Await ($en.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  function Merge-RecognizedLines($Russian,$English){
    $lines=@($Russian.Lines | ForEach-Object {$_.Text})
    $english=@($English.Lines | ForEach-Object {$_.Text})
    if($lines.Count -eq $english.Count){
      for($i=0;$i -lt $lines.Count;$i++){
        if(($lines[$i] -notmatch '[\p{IsCyrillic}]') -and $english[$i] -match '[A-Za-z]'){$lines[$i]=$english[$i]}
      }
    }
    if(!$lines.Count){$lines=$english}
    return $lines
  }
  function Is-ExpandedReading([string]$Before,[string]$After){
    $a=($Before -replace '\s','').ToUpperInvariant()
    $b=($After -replace '\s','').ToUpperInvariant()
    if(!$a.Length -or $b.Length -le $a.Length){return $false}
    # A smaller rendering sometimes recovers punctuation or missing glyphs.
    # Require the baseline characters to remain in order; don't replace
    # already recognized words with an unrelated or shorter candidate.
    $next=0
    foreach($char in $a.ToCharArray()){
      $at=$b.IndexOf($char,$next)
      if($at -lt 0){return $false}
      $next=$at+1
    }
    return $true
  }
  # Preserve the established large-glyph pass (it can correct mistaken letters,
  # not only add omitted symbols). Subsequent expansion passes are more
  # conservative so mixed small/large text is not degraded.
  $heights=@($r.Lines | ForEach-Object {$_.Words} | ForEach-Object {$_.BoundingRect.Height} | Sort-Object)
  $initialScaled=$false
  if($heights.Count -gt 0 -and $heights[[int][Math]::Floor($heights.Count/2)] -ge 38){
    $null=[Windows.Graphics.Imaging.BitmapTransform,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
    $transform=[Windows.Graphics.Imaging.BitmapTransform]::new()
    $transform.ScaledWidth=[uint32][Math]::Max(1,[Math]::Round($decoder.PixelWidth*0.8))
    $transform.ScaledHeight=[uint32][Math]::Max(1,[Math]::Round($decoder.PixelHeight*0.8))
    $small=Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,[Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,$transform,[Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,[Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try{
      $r2=Await ($ru.RecognizeAsync($small)) ([Windows.Media.Ocr.OcrResult])
      $e2=Await ($en.RecognizeAsync($small)) ([Windows.Media.Ocr.OcrResult])
      if(@($r2.Lines | ForEach-Object {$_.Text}).Count -ge @($r.Lines | ForEach-Object {$_.Text}).Count -and @($e2.Lines | ForEach-Object {$_.Text}).Count -ge @($e.Lines | ForEach-Object {$_.Text}).Count){$r=$r2;$e=$e2;$initialScaled=$true}
    } finally { $small.Dispose() }
  }
  $lines=@(Merge-RecognizedLines $r $e)
  $large=@()
  $rLines=@($r.Lines | ForEach-Object {$_})
  if($rLines.Count -eq $lines.Count){
    for($i=0;$i -lt $rLines.Count;$i++){
      $heights=@($rLines[$i].Words | ForEach-Object {$_.BoundingRect.Height} | Sort-Object)
      if($heights.Count -gt 0 -and $heights[[int][Math]::Floor($heights.Count/2)] -ge 28){$large+=@($i)}
    }
  }
  # WinRT can omit operators and other characters in large bold glyphs.
  # Two bounded smaller renderings recover some of them without replacing
  # tiny text elsewhere. Merge only equally aligned line counts.
  if($large.Count){
    $null=[Windows.Graphics.Imaging.BitmapTransform,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
    foreach($factor in @(0.8,0.65)){
      if($initialScaled -and $factor -eq 0.8){continue}
      $transform=[Windows.Graphics.Imaging.BitmapTransform]::new()
      $transform.ScaledWidth=[uint32][Math]::Max(1,[Math]::Round($decoder.PixelWidth*$factor))
      $transform.ScaledHeight=[uint32][Math]::Max(1,[Math]::Round($decoder.PixelHeight*$factor))
      $small=Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,[Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,$transform,[Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,[Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
      try{
        $r2=Await ($ru.RecognizeAsync($small)) ([Windows.Media.Ocr.OcrResult])
        $e2=Await ($en.RecognizeAsync($small)) ([Windows.Media.Ocr.OcrResult])
        $candidate=@(Merge-RecognizedLines $r2 $e2)
        if($candidate.Count -eq $lines.Count){
          foreach($index in $large){
            if($null -ne $candidate[$index] -and (Is-ExpandedReading $lines[$index] $candidate[$index])){$lines[$index]=$candidate[$index]}
          }
        }
      } finally { $small.Dispose() }
    }
  }
  [Console]::WriteLine((@{text=($lines -join "`n")} | ConvertTo-Json -Compress))
} finally {
  if($bitmap){$bitmap.Dispose()}
  if($writer){$writer.Dispose()}
  if($stream){$stream.Dispose()}
}
