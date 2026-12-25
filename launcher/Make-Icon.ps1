$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$path=Join-Path $PSScriptRoot 'LocalAIStudio.ico'
$entries=@()
foreach($size in @(16,24,32,48,64,128,256)){
    $bitmap=[Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g=[Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([Drawing.Color]::Transparent)
    $g.ScaleTransform($size/64.0,$size/64.0)
    $r=[Drawing.RectangleF]::new(2,2,60,60)
    $shape=[Drawing.Drawing2D.GraphicsPath]::new()
    $shape.AddArc(2,2,34,34,180,90);$shape.AddArc(28,2,34,34,270,90);$shape.AddArc(28,28,34,34,0,90);$shape.AddArc(2,28,34,34,90,90);$shape.CloseFigure()
    $bg=[Drawing.Drawing2D.PathGradientBrush]::new($shape)
    $bg.CenterColor=[Drawing.ColorTranslator]::FromHtml('#4D372D')
    $bg.SurroundColors=@([Drawing.ColorTranslator]::FromHtml('#2C201A'))
    $g.FillPath($bg,$shape)
    $border=[Drawing.Pen]::new([Drawing.Color]::FromArgb(125,216,170,145),1.6)
    $g.DrawPath($border,$shape)
    $gradient=[Drawing.Drawing2D.LinearGradientBrush]::new($r,[Drawing.ColorTranslator]::FromHtml('#D8AA91'),[Drawing.ColorTranslator]::FromHtml('#F3E8DE'),48)
    $pen=[Drawing.Pen]::new($gradient,3.7);$pen.LineJoin=[Drawing.Drawing2D.LineJoin]::Round
    $thin=[Drawing.Pen]::new($gradient,2.4);$thin.StartCap=[Drawing.Drawing2D.LineCap]::Round;$thin.EndCap=[Drawing.Drawing2D.LineCap]::Round
    $nodes=@([Drawing.PointF]::new(32,13),[Drawing.PointF]::new(49,23),[Drawing.PointF]::new(49,42),[Drawing.PointF]::new(32,51),[Drawing.PointF]::new(15,41),[Drawing.PointF]::new(15,23))
    $g.DrawPolygon($pen,[Drawing.PointF[]]$nodes)
    foreach($p in $nodes){$g.DrawLine($thin,$p.X,$p.Y,32,32)}
    $mint=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#FFEEDC'))
    foreach($p in $nodes){$g.FillEllipse($mint,$p.X-3.2,$p.Y-3.2,6.4,6.4)}
    $center=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#A6C4AC'));$g.FillEllipse($center,27,27,10,10);$center.Dispose()
    if($size -eq 256){$bitmap.Save((Join-Path $PSScriptRoot 'LocalAIStudio.png'),[Drawing.Imaging.ImageFormat]::Png)}
    # Classic 32-bit BMP/DIB icon entry, with alpha and padded 1-bit AND mask.
    # This avoids buggy PNG-in-ICO decoding in Windows' older icon consumers.
    $maskStride=[int]([Math]::Ceiling($size/32.0)*4)
    $pixels=[byte[]]::new($size*$size*4);$mask=[byte[]]::new($maskStride*$size)
    for($y=0;$y -lt $size;$y++){
        $srcY=$size-1-$y
        for($x=0;$x -lt $size;$x++){
            $c=$bitmap.GetPixel($x,$srcY);$i=($y*$size+$x)*4
            $pixels[$i]=$c.B;$pixels[$i+1]=$c.G;$pixels[$i+2]=$c.R;$pixels[$i+3]=$c.A
            if($c.A -eq 0){$m=$y*$maskStride+[int][Math]::Floor($x/8.0);$mask[$m]=[byte]($mask[$m] -bor (128 -shr ($x%8)))}
        }
    }
    $stream=[IO.MemoryStream]::new();$writer=[IO.BinaryWriter]::new($stream)
    $writer.Write([UInt32]40);$writer.Write([int]$size);$writer.Write([int]($size*2));$writer.Write([UInt16]1);$writer.Write([UInt16]32)
    $writer.Write([UInt32]0);$writer.Write([UInt32]($pixels.Length+$mask.Length));$writer.Write([int]0);$writer.Write([int]0);$writer.Write([UInt32]0);$writer.Write([UInt32]0)
    $writer.Write($pixels);$writer.Write($mask);$writer.Flush()
    $entries+=@([pscustomobject]@{Size=$size;Bytes=$stream.ToArray()})
    $writer.Dispose();$mint.Dispose();$thin.Dispose();$pen.Dispose();$gradient.Dispose();$border.Dispose();$bg.Dispose();$shape.Dispose();$g.Dispose();$bitmap.Dispose()
}
$temp=$path+'.new';$writer=[IO.BinaryWriter]::new([IO.File]::Open($temp,[IO.FileMode]::Create))
try{
    $writer.Write([UInt16]0);$writer.Write([UInt16]1);$writer.Write([UInt16]$entries.Count);$offset=6+16*$entries.Count
    foreach($e in $entries){
        $dim=if($e.Size -eq 256){[byte]0}else{[byte]$e.Size}
        $writer.Write($dim);$writer.Write($dim);$writer.Write([byte]0);$writer.Write([byte]0)
        $writer.Write([UInt16]1);$writer.Write([UInt16]32);$writer.Write([UInt32]$e.Bytes.Length);$writer.Write([UInt32]$offset);$offset+=$e.Bytes.Length
    }
    foreach($e in $entries){$writer.Write([byte[]]$e.Bytes)}
}finally{$writer.Dispose()}
$check=[Drawing.Icon]::new($temp,64,64);try{$bmp=$check.ToBitmap();try{if($bmp.GetPixel(32,32).G -lt 100){throw 'Invalid icon center pixel'}}finally{$bmp.Dispose()}}finally{$check.Dispose()}
Move-Item -LiteralPath $temp -Destination $path -Force
