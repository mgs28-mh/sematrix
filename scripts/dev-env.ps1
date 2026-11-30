# Dot-source this before running npm in app\ so that nothing is cached on drive C:
#   . .\scripts\dev-env.ps1
# npm's package cache and Electron's download cache both go to <repo>\.cache (git-ignored).

$repo = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $repo ".cache"
New-Item -ItemType Directory -Force (Join-Path $cache "npm") | Out-Null
New-Item -ItemType Directory -Force (Join-Path $cache "electron") | Out-Null

$env:npm_config_cache = Join-Path $cache "npm"
$env:ELECTRON_CACHE = Join-Path $cache "electron"
$env:electron_config_cache = Join-Path $cache "electron"
# electron-builder downloads NSIS and helpers to %LOCALAPPDATA%\electron-builder by default.
$env:ELECTRON_BUILDER_CACHE = Join-Path $cache "electron-builder"
# PyInstaller (scripts/build-engine.ps1) and R temp files (testthat, build-r-portable.ps1).
$env:PYINSTALLER_CONFIG_DIR = Join-Path $cache "pyinstaller"
$env:TMPDIR = Join-Path $cache "rtmp"
New-Item -ItemType Directory -Force $env:TMPDIR | Out-Null
$env:npm_config_update_notifier = "false"
$env:npm_config_fund = "false"
# Engine job files and pytest temp folders (defaults are under %LOCALAPPDATA% on C).
$env:SEMATRIX_TMP = Join-Path $cache "tmp"
# Autosave / recovery working directory (ADR-025, ADR-040).
$env:SEMATRIX_WORK = Join-Path $cache "work"
# Generic temp for tools that ignore the settings above (electron-builder elevate staging, etc.).
$env:TEMP = Join-Path $cache "tmp"
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$env:PYTEST_DEBUG_TEMPROOT = Join-Path $cache "pytest"
New-Item -ItemType Directory -Force $env:PYTEST_DEBUG_TEMPROOT | Out-Null
$env:PIP_NO_CACHE_DIR = "1"

Write-Host "npm cache      -> $env:npm_config_cache"
Write-Host "electron cache -> $env:ELECTRON_CACHE"
Write-Host "job + test tmp -> $cache\tmp, $cache\pytest, autosave -> $cache\work"
