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
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)

    $pad = [single]($Size * 0.06)
    $rect = New-Object System.Drawing.RectangleF($pad, $pad, ([single]($Size) - 2 * $pad), ([single]($Size) - 2 * $pad))
    $path = New-RoundedRectPath -Rect $rect -Radius ([single]($Size * 0.24))

    $ink = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 36, 30, 23))
    $g.FillPath($ink, $path)

    $dotSize = [single]($Size * 0.15)
    $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 122, 69))
    $g.FillEllipse($accent, [single]($Size * 0.61), [single]($Size * 0.2), $dotSize, $dotSize)

    $font = New-Object System.Drawing.Font('Georgia', [single]($Size * 0.56), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $fmt = New-Object System.Drawing.StringFormat
    $fmt.Alignment = [System.Drawing.StringAlignment]::Center
    $fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
    $cream = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 250, 245, 234))
    $textRect = New-Object System.Drawing.RectangleF([single]0, [single]($Size * 0.05), [single]$Size, [single]$Size)
    $g.DrawString('Y', $font, $cream, $textRect, $fmt)

    $bmp.Save($File, [System.Drawing.Imaging.ImageFormat]::Png)

    $g.Dispose(); $bmp.Dispose(); $path.Dispose(); $ink.Dispose(); $accent.Dispose(); $cream.Dispose(); $font.Dispose(); $fmt.Dispose()
}

New-YappIcon -Size 256 -File (Join-Path $outDir 'icon.png')
New-YappIcon -Size 32 -File (Join-Path $outDir 'tray.png')
Write-Host "Wrote icons to $outDir"
