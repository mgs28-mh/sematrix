<#
.SYNOPSIS
  Build the Windows installer: build\installer\SEMatrix-Setup-<version>.exe (docs/13).

.DESCRIPTION
  1. portable R      scripts\build-r-portable.ps1  -> build\r, build\rworker
  2. engine          scripts\build-engine.ps1      -> build\orchestrator
  3. app             npm run build (Vite + tsc)    -> app\dist, app\dist-electron
  4. installer       electron-builder (NSIS, per user, file associations .semproj/.semmodel)
  5. check           scripts\check-packaged.py on win-unpacked\resources (PLS vs SmartPLS 4)

  -RSource Local reuses r\R-4.4.3 (offline); CI and releases use Download (SHA-256 checked).
  -SkipR / -SkipEngine reuse an earlier build\r or build\orchestrator.
  Every cache stays in <repo>\.cache (scripts\dev-env.ps1).
#>
[CmdletBinding()]
param(
  [ValidateSet("Download", "Local")] [string] $RSource = "Download",
  [switch] $SkipR,
  [switch] $SkipEngine
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "dev-env.ps1") | Out-Null
function Step($text) { Write-Host "`n#### $text" -ForegroundColor Yellow }
function Run([string] $script, [string[]] $arguments = @()) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot $script) @arguments
  if ($LASTEXITCODE -ne 0) { throw "$script failed ($LASTEXITCODE)" }
}

if (-not $SkipR) { Step "1/5 portable R"; Run "build-r-portable.ps1" @("-Source", $RSource) }
if (-not $SkipEngine) { Step "2/5 engine"; Run "build-engine.ps1" }
foreach ($need in @("build\r\bin\x64\Rscript.exe", "build\rworker\worker.R", "build\orchestrator\sematrix-engine.exe")) {
  if (-not (Test-Path (Join-Path $repo $need))) { throw "missing $need" }
}

Push-Location (Join-Path $repo "app")
try {
  Step "3/5 app"
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
  Step "4/5 installer (electron-builder)"
  # Terminals inside VS Code set this; electron-builder must see a normal Electron.
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  npx electron-builder --win --x64 --publish never
  if ($LASTEXITCODE -ne 0) { throw "electron-builder failed" }
} finally {
  Pop-Location
}

Step "5/5 check packaged engine"
& (Join-Path $repo ".venv\Scripts\python.exe") (Join-Path $PSScriptRoot "check-packaged.py")
if ($LASTEXITCODE -ne 0) { throw "packaged check failed" }

$setup = Get-ChildItem (Join-Path $repo "build\installer") -Filter "SEMatrix-Setup-*.exe" | Sort-Object LastWriteTime | Select-Object -Last 1
$hash = (Get-FileHash $setup.FullName -Algorithm SHA256).Hash.ToLower()
$version = (Get-Content (Join-Path $repo "app\package.json") -Raw | ConvertFrom-Json).version
# latest.json for the team share (ADR-026): the app compares versions (SHA-256 is recorded for manual verification).
$latest = [ordered]@{ version = $version; file = $setup.Name; sha256 = $hash; notes = "" }
# Without a BOM (Set-Content -Encoding utf8 adds one): installed 0.1.0 apps cannot read it otherwise.
$json = ($latest | ConvertTo-Json) + "`n"
[System.IO.File]::WriteAllText((Join-Path $setup.DirectoryName "latest.json"), $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ("`ninstaller: {0} ({1:N0} MB)`nsha256:    {2}" -f $setup.FullName, ($setup.Length / 1MB), $hash) -ForegroundColor Green
