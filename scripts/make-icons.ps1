$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root 'assets'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-RoundedRectPath {
    param([System.Drawing.RectangleF]$Rect, [single]$Radius)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $Radius * 2
    $path.AddArc($Rect.X, $Rect.Y, $d, $d, 180, 90)
    $path.AddArc($Rect.Right - $d, $Rect.Y, $d, $d, 270, 90)
    $path.AddArc($Rect.Right - $d, $Rect.Bottom - $d, $d, $d, 0, 90)
    $path.AddArc($Rect.X, $Rect.Bottom - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function New-YappIcon {
    param([int]$Size, [string]$File)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $pad = [single]($Size * 0.06)
    $rect = New-Object System.Drawing.RectangleF($pad, $pad, ([single]($Size) - 2 * $pad), ([single]($Size) - 2 * $pad))
    $path = New-RoundedRectPath -Rect $rect -Radius ([single]($Size * 0.24))

    $bg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 20, 20, 20))
    $g.FillPath($bg, $path)

    $strokeWidth = [single]($Size * $(if ($Size -le 48) { 0.145 } else { 0.125 }))
    $fg = [System.Drawing.Color]::FromArgb(255, 250, 250, 250)
    $pen = New-Object System.Drawing.Pen($fg, $strokeWidth)
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

    # Minimalist geometric lowercase "y": continuous right arm + descender, left arm joins smoothly.
    $pTopLeft = New-Object System.Drawing.PointF([single]($Size * 0.30), [single]($Size * 0.27))
    $pJoin = New-Object System.Drawing.PointF([single]($Size * 0.50), [single]($Size * 0.58))
    $pTopRight = New-Object System.Drawing.PointF([single]($Size * 0.70), [single]($Size * 0.27))
    $pTail = New-Object System.Drawing.PointF([single]($Size * 0.38), [single]($Size * 0.77))

    $g.DrawLine($pen, $pTopRight, $pTail)
    $g.DrawLine($pen, $pTopLeft, $pJoin)

    $bmp.Save($File, [System.Drawing.Imaging.ImageFormat]::Png)

    $g.Dispose(); $bmp.Dispose(); $path.Dispose(); $bg.Dispose(); $pen.Dispose()
}

New-YappIcon -Size 256 -File (Join-Path $outDir 'icon.png')
New-YappIcon -Size 32 -File (Join-Path $outDir 'tray.png')
Write-Host "Wrote icons to $outDir"
