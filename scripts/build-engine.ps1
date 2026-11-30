<#
.SYNOPSIS
  Build the engine (Python orchestrator) as a PyInstaller one-folder app: build\orchestrator.

.DESCRIPTION
  One-folder, not one-file: fewer antivirus false positives and no unpacking to %TEMP% at start
  (docs/13). PyInstaller's own cache goes to .cache\pyinstaller, never drive C.
  Needs: .venv with `pip install --no-cache-dir -e "orchestrator[dev,build]"`.

  After the build, the engine is started once with a JSON-RPC request on stdin to check that the
  frozen app imports, finds its data files (catalog, rules, templates) and answers.
#>
[CmdletBinding()]
param([string] $OutDir)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path $repo "build" }
$python = Join-Path $repo ".venv\Scripts\python.exe"
$work = Join-Path $repo ".cache\pyinstaller-work"
$env:PYINSTALLER_CONFIG_DIR = Join-Path $repo ".cache\pyinstaller"
$env:PIP_NO_CACHE_DIR = "1"
$dist = Join-Path $OutDir "orchestrator"

function Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }

& $python -c "import PyInstaller" 2>$null
if ($LASTEXITCODE -ne 0) { throw "PyInstaller missing: .venv\Scripts\python -m pip install --no-cache-dir -e `"orchestrator[dev,build]`"" }

if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
Step "PyInstaller one-folder -> $dist"
& $python -m PyInstaller `
  --noconfirm --clean --onedir --console `
  --name sematrix-engine `
  --distpath $OutDir `
  --workpath $work `
  --specpath $work `
  --paths (Join-Path $repo "orchestrator") `
  --collect-data sematrix `
  --collect-data docx `
  --collect-submodules sematrix `
  --hidden-import pyreadstat._readstat_writer `
  --exclude-module tkinter `
  --exclude-module matplotlib `
  --exclude-module IPython `
  --exclude-module pytest `
  (Join-Path $PSScriptRoot "engine\sematrix_engine.py")
if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed ($LASTEXITCODE)" }
Move-Item (Join-Path $OutDir "sematrix-engine") $dist

Step "check: frozen engine answers model.validate"
$exe = Join-Path $dist "sematrix-engine.exe"
$request = '{"jsonrpc":"2.0","id":1,"method":"model.validate","params":{"model":{"constructs":[{"id":"A","indicators":["a1","a2"],"mode":"reflective"},{"id":"B","indicators":["b1"],"mode":"single_item"}],"paths":[{"from":"A","to":"B"}]}}}'
$env:SEMATRIX_LOG_DIR = Join-Path $repo ".cache\logs"
# Windows PowerShell 5.1 re-encodes piped strings; feed the request from an ASCII file instead.
$reqFile = Join-Path $repo ".cache\tmp\engine-check.ndjson"
New-Item -ItemType Directory -Force (Split-Path $reqFile) | Out-Null
[System.IO.File]::WriteAllText($reqFile, $request + "`n", [System.Text.Encoding]::ASCII)
# Full path to cmd.exe: on CI runners Rtools puts a non-executable `cmd` (C:\rtools44\usr\bin) first on PATH.
$cmdExe = if ($env:ComSpec) { $env:ComSpec } else { Join-Path $env:SystemRoot "System32\cmd.exe" }
$reply = & $cmdExe /c "`"$exe`" < `"$reqFile`" 2>nul" | Select-Object -First 1
if (-not $reply -or $reply -notmatch '"valid":true') { throw "frozen engine check failed: $reply" }

$size = (Get-ChildItem $dist -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("engine ready: {0} ({1:N0} MB)" -f $dist, $size) -ForegroundColor Green
