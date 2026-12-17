$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'helpers\YappHelper.cs'
$outDir = Join-Path $root 'bin'
$out = Join-Path $outDir 'yapp-helper.exe'

New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$csc = @(
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $csc) { throw 'Could not find the .NET Framework 4 C# compiler (csc.exe).' }

& $csc /nologo /optimize+ /target:exe /r:System.Windows.Forms.dll "/out:$out" $source
if ($LASTEXITCODE -ne 0) { throw "Helper build failed (exit $LASTEXITCODE)." }

Write-Host "Built $out"
