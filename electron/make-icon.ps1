Add-Type -AssemblyName System.Drawing

$S = 1024
function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

$bmp = New-Object System.Drawing.Bitmap($S, $S, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.InterpolationMode = 'HighQualityBicubic'
$g.PixelOffsetMode = 'HighQuality'
$g.TextRenderingHint = 'AntiAliasGridFit'

# Arka plan: yuvarlatılmış köşeli koyu gradyan
$bg = New-RoundedPath 8 8 ($S - 16) ($S - 16) 190
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Point(0, 0)),
  (New-Object System.Drawing.Point($S, $S)),
  [System.Drawing.Color]::FromArgb(255, 13, 17, 26),
  [System.Drawing.Color]::FromArgb(255, 33, 44, 60))
$g.FillPath($brush, $bg)

# Hafif iç çerçeve
$pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(60, 240, 185, 11), 6)
$g.DrawPath($pen, $bg)

# Soluk yatay grid
$grid = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(26, 255, 255, 255), 5)
foreach ($gy in 300, 440, 580, 720) { $g.DrawLine($grid, 150, $gy, 874, $gy) }

# Fiyat alanı (trend çizgisi) — altta yükselen sarı çizgi
$area = New-Object System.Drawing.Drawing2D.GraphicsPath
$area.AddLine(150, 760, 300, 690)
$area.AddLine(300, 690, 450, 590)
$area.AddLine(450, 590, 600, 470)
$area.AddLine(600, 470, 760, 350)
$area.AddLine(760, 350, 874, 250)
$linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(120, 240, 185, 11), 16)
$linePen.StartCap = 'Round'; $linePen.EndCap = 'Round'; $linePen.LineJoin = 'Round'
$g.DrawPath($linePen, $area)

# Mumlar: koyu gövde, yeşil/kırmızı fitil+gövde
$green = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 22, 199, 132))
$red   = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 234, 57, 67))
$yellow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 240, 185, 11))

function Mum([single]$x, [single]$w, [single]$top, [single]$bot, [single]$wickTop, [single]$wickBottom, $brush) {
  $wp = New-Object System.Drawing.Pen($brush.Color, 20)
  $g.DrawLine($wp, $x + $w / 2, $wickTop, $x + $w / 2, $wickBottom)
  $path = New-RoundedPath $x $top $w ($bot - $top) 22
  $g.FillPath($brush, $path)
  $path.Dispose()
}

Mum 200 130 620 830 560 900 $green
Mum 380 130 470 700 410 760 $green
Mum 560 130 520 690 460 760 $green
Mum 740 130 330 520 280 590 $yellow

# Işık parlaması
$glow = New-Object System.Drawing.Drawing2D.GraphicsPath
$glow.AddEllipse(-200, -280, 900, 900)
$gb = New-Object System.Drawing.Drawing2D.PathGradientBrush($glow)
$gb.CenterColor = [System.Drawing.Color]::FromArgb(34, 255, 255, 255)
$gb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 255, 255))
$g.FillPath($gb, $glow)

$g.Dispose()

$out = Join-Path $PSScriptRoot "icon-master.png"
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Host "master: $out"
