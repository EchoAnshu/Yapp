param(
    [string]$EngineDir = (Join-Path $HOME 'whisper'),
    [string]$Model = 'small.en',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$headers = @{ 'User-Agent' = 'Yapp-setup' }

function Get-Download([string]$Url, [string]$OutFile) {
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($curl) {
        & $curl.Source -L --fail --silent --show-error --retry 3 --retry-delay 2 -o $OutFile $Url
        if ($LASTEXITCODE -eq 0) { return }
        throw "Download failed (curl exit $LASTEXITCODE)."
    }
    Invoke-WebRequest -Uri $Url -OutFile $OutFile -Headers $headers
}

$binDir = Join-Path $EngineDir 'bin'
$cli = Join-Path $binDir 'whisper-cli.exe'
$modelFile = Join-Path $EngineDir ("ggml-{0}.bin" -f $Model)
$hadError = $false

if ($Force -or -not (Test-Path -LiteralPath $cli)) {
    Write-Host 'Finding the newest whisper.cpp Windows build...'
    $releases = Invoke-RestMethod -Uri 'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=10' -Headers $headers
    $asset = $null
    foreach ($release in $releases) {
        $hit = $release.assets | Where-Object { $_.name -eq 'whisper-bin-x64.zip' } | Select-Object -First 1
        if ($hit) { $asset = $hit; break }
    }
    if (-not $asset) { throw 'Could not find whisper-bin-x64.zip in recent whisper.cpp releases.' }

    $zip = Join-Path $env:TEMP 'yapp-whisper-bin.zip'
    $extract = Join-Path $env:TEMP 'yapp-whisper-extract'
    Write-Host ("Downloading {0} ({1:N1} MB)..." -f $asset.name, ($asset.size / 1MB))
    Get-Download $asset.browser_download_url $zip

    if (Test-Path -LiteralPath $extract) { Remove-Item -LiteralPath $extract -Recurse -Force }
    Expand-Archive -LiteralPath $zip -DestinationPath $extract -Force
    $found = Get-ChildItem -LiteralPath $extract -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
    if (-not $found) { throw 'whisper-cli.exe was not inside the downloaded archive.' }

    New-Item -ItemType Directory -Force -Path $binDir | Out-Null
    Copy-Item -Path (Join-Path $found.Directory.FullName '*') -Destination $binDir -Recurse -Force
    Remove-Item -LiteralPath $zip, $extract -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "Engine installed to $binDir"
} else {
    Write-Host "Engine already present: $cli"
}

if ($Force -or -not (Test-Path -LiteralPath $modelFile)) {
    $url = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-{0}.bin" -f $Model
    $partial = $modelFile + '.part'
    Write-Host "Downloading ggml-$Model.bin (go grab a coffee, this is a few hundred MB)..."
    New-Item -ItemType Directory -Force -Path $EngineDir | Out-Null
    try {
        Get-Download $url $partial
        Move-Item -LiteralPath $partial -Destination $modelFile -Force
    } catch {
        $hadError = $true
        Write-Host "Model download did not finish: $($_.Exception.Message)"
        Write-Host "Run setup again to retry."
    }
    if (-not $hadError) { Write-Host "Model saved to $modelFile" }
} else {
    Write-Host "Model already present: $modelFile"
}

Write-Host ''
Write-Host "Engine: $cli"
Write-Host "Model:  $modelFile"
if ($hadError) { exit 1 }

Write-Host ''
if ($Model -eq 'small.en') {
    Write-Host 'Tip: for Hinglish or other languages, run: npm run setup -- -Model small'
    Write-Host '     or use Groq cloud in Settings (best Hinglish accuracy, needs a free API key).'
}
Write-Host 'Done. Start Yapp with: npm start'
