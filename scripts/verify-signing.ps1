param(
    [string]$Dist = (Join-Path (Split-Path -Parent $PSScriptRoot) 'dist'),
    [switch]$AllowUntrusted
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Dist)) {
    Write-Host "No dist folder at $Dist. Run npm run dist (or dist:signed / dist:azure) first."
    exit 1
}

$distPath = (Resolve-Path -LiteralPath $Dist).Path
$unpacked = Join-Path $distPath 'win-unpacked'
$targets = @(
    (Join-Path $unpacked 'Yapp.exe'),
    (Join-Path $unpacked 'resources\bin\yapp-helper.exe'),
    (Join-Path $unpacked 'resources\bin\whisper\whisper-cli.exe'),
    (Join-Path $unpacked 'resources\bin\whisper\whisper-server.exe')
)
$targets += Get-ChildItem -LiteralPath $distPath -Filter 'Yapp-*.exe' -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }

$failures = 0
$rows = foreach ($file in $targets) {
    if (-not (Test-Path -LiteralPath $file)) {
        Write-Host "Missing: $file"
        $failures++
        continue
    }
    $sig = Get-AuthenticodeSignature -LiteralPath $file
    $trusted = $sig.Status -eq 'Valid'
    $present = $sig.SignerCertificate -and ($trusted -or ($AllowUntrusted -and ($sig.Status -eq 'UnknownError' -or $sig.Status -eq 'NotTrusted')))
    if (-not $present) { $failures++ }
    [pscustomobject]@{
        File   = Split-Path -Leaf $file
        Status = $sig.Status
        OK     = $present
        Signer = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
    }
}

$rows | Format-Table -AutoSize

if ($failures -gt 0) {
    Write-Host "Signing check failed for $failures file(s)."
    exit 1
}

if ($AllowUntrusted) {
    Write-Host 'All files carry an Authenticode signature (untrusted roots allowed).'
} else {
    Write-Host 'All files carry a trusted Authenticode signature.'
}
exit 0
