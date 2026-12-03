<#
.SYNOPSIS
  Build the portable R that ships inside the installer (docs/13, ADR-024).

.DESCRIPTION
  Output: build\r (R x64 + library\ with the runtime packages only) and build\rworker
  (worker.R + R\*.R, without renv, .Rprofile or .Renviron).

  -Source Download  official CRAN installer, SHA-256 checked against scripts\r-installer.sha256,
                    silent install into build\r (what CI and release builds use).
  -Source Local     copy the development R in r\R-4.4.3 (offline, same locked version).

  Packages come from rworker\renv\library (restored from renv.lock, Posit PPM snapshot); only
  the runtime packages and their recursive dependencies are copied. Help, docs and tests are
  removed. Everything is written inside the repo (never to drive C).

.EXAMPLE
  .\scripts\build-r-portable.ps1 -Source Local
#>
[CmdletBinding()]
param(
  [ValidateSet("Download", "Local")] [string] $Source = "Download",
  [string] $RVersion = "4.4.3",
  [string] $OutDir
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path $repo "build" }
$rOut = Join-Path $OutDir "r"
$workerOut = Join-Path $OutDir "rworker"
$cache = Join-Path $repo ".cache"
$env:TMPDIR = Join-Path $cache "rtmp"
New-Item -ItemType Directory -Force $env:TMPDIR, $OutDir | Out-Null

# Runtime packages called by worker.R and its modules (docs/04, docs/05). Their dependencies are
# resolved below, so dev-only packages such as testthat are left out.
$runtime = @("seminr", "cSEM", "lavaan", "semTools", "psych", "nortest", "nanoparquet", "jsonlite")

function Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }

# Multi-line R code is written to a file: passing it through -e depends on line endings.
function Invoke-R([string] $Rscript, [string] $Code) {
  $file = Join-Path $env:TMPDIR ("build-" + [guid]::NewGuid().ToString("N").Substring(0, 8) + ".R")
  Set-Content -Path $file -Value $Code -Encoding ascii
  try { & $Rscript --vanilla $file } finally { Remove-Item -Force $file -ErrorAction SilentlyContinue }
}

if (Test-Path $rOut) { Step "remove old $rOut"; Remove-Item -Recurse -Force $rOut }

if ($Source -eq "Local") {
  $devR = Join-Path $repo "r\R-$RVersion"
  if (-not (Test-Path (Join-Path $devR "bin\x64\Rscript.exe"))) { throw "development R not found: $devR" }
  Step "copy $devR"
  robocopy $devR $rOut /E /NFL /NDL /NJH /NJS /NP /XF unins000.exe unins000.dat | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed ($LASTEXITCODE)" }
} else {
  $installer = Join-Path $cache "downloads\R-$RVersion-win.exe"
  $hashFile = Join-Path $PSScriptRoot "r-installer.sha256"
  if (-not (Test-Path $hashFile)) { throw "missing $hashFile (expected SHA-256 of R-$RVersion-win.exe)" }
  # One "<sha256>  <file>" line per installer (Windows and macOS share the file, ADR-061).
  $line = Get-Content $hashFile | Where-Object { $_ -match "^\s*([0-9a-fA-F]{64})\s+\*?R-$RVersion-win\.exe\s*$" } | Select-Object -First 1
  if (-not $line) { throw "no SHA-256 for R-$RVersion-win.exe in $hashFile" }
  $expected = ($line.Trim() -split "\s+")[0].ToLower()
  if (-not (Test-Path $installer)) {
    New-Item -ItemType Directory -Force (Split-Path $installer) | Out-Null
    $url = "https://cran.r-project.org/bin/windows/base/old/$RVersion/R-$RVersion-win.exe"
    Step "download $url"
    Invoke-WebRequest -Uri $url -OutFile $installer -UseBasicParsing
  }
  $actual = (Get-FileHash $installer -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $expected) { throw "SHA-256 mismatch for $installer`n expected $expected`n actual   $actual" }
  Step "silent install into $rOut"
  $p = Start-Process -FilePath $installer -Wait -PassThru -ArgumentList @(
    "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NOICONS", "/CURRENTUSER", "/COMPONENTS=main,x64",
    "/MERGETASKS=!desktopicon,!recordversion,!associate", "/DIR=`"$rOut`""
  )
  if ($p.ExitCode -ne 0) { throw "R installer exited with $($p.ExitCode)" }
  Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $rOut "unins000.exe"), (Join-Path $rOut "unins000.dat")
}

$rscript = Join-Path $rOut "bin\x64\Rscript.exe"
$renvLib = Join-Path $repo "rworker\renv\library\windows\R-4.4\x86_64-w64-mingw32"
if (-not (Test-Path (Join-Path $renvLib "seminr"))) {
  throw "renv library missing. Run: cd rworker; ..\r\R-$RVersion\bin\x64\Rscript.exe -e `"renv::restore()`""
}
$lib = Join-Path $rOut "library-site"
New-Item -ItemType Directory -Force $lib | Out-Null

Step "resolve runtime dependencies"
$roots = ($runtime | ForEach-Object { "'$_'" }) -join ","
$expr = @"
ip <- installed.packages(lib.loc = '$($renvLib -replace '\\','/')')
deps <- tools::package_dependencies(c($roots), db = ip, which = c('Depends','Imports','LinkingTo'), recursive = TRUE)
pkgs <- sort(unique(c(c($roots), unlist(deps))))
pkgs <- pkgs[pkgs %in% rownames(ip)]
cat(pkgs, sep = '\n')
"@
$pkgs = Invoke-R $rscript $expr
if ($LASTEXITCODE -ne 0) { throw "dependency resolution failed" }
Step "copy $($pkgs.Count) packages"
foreach ($pkg in $pkgs) {
  robocopy (Join-Path $renvLib $pkg) (Join-Path $lib $pkg) /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy $pkg failed" }
}
# The installed layout (docs/13) calls this folder r\library next to R's own base library.
# R keeps base packages in r\library already, so the bundled packages go into the same folder.
Get-ChildItem $lib -Directory | ForEach-Object {
  $target = Join-Path $rOut "library\$($_.Name)"
  if (-not (Test-Path $target)) { Move-Item $_.FullName $target }
}
Remove-Item -Recurse -Force $lib

Step "prune doc, help, html, tests, po, Tcl, sources"
foreach ($dir in @("doc", "tests", "src", "include", "Tcl", "share\texmf", "share\locale")) {
  $path = Join-Path $rOut $dir
  if (Test-Path $path) { Remove-Item -Recurse -Force $path }
}
Get-ChildItem (Join-Path $rOut "library") -Directory | ForEach-Object {
  foreach ($sub in @("doc", "html", "help", "tests", "po", "demo", "examples", "unitTests")) {
    $path = Join-Path $_.FullName $sub
    if (Test-Path $path) { Remove-Item -Recurse -Force $path }
  }
}

Step "copy worker to $workerOut"
if (Test-Path $workerOut) { Remove-Item -Recurse -Force $workerOut }
New-Item -ItemType Directory -Force (Join-Path $workerOut "R") | Out-Null
Copy-Item (Join-Path $repo "rworker\worker.R") $workerOut
Copy-Item (Join-Path $repo "rworker\R\*.R") (Join-Path $workerOut "R")
Copy-Item (Join-Path $repo "rworker\renv.lock") $workerOut

Step "check: packages load in the portable R with --vanilla, versions match renv.lock"
$check = @"
lock <- jsonlite::fromJSON('$((Join-Path $workerOut 'renv.lock') -replace '\\','/')')`$Packages
for (p in c($roots)) {
  suppressPackageStartupMessages(library(p, character.only = TRUE))
  v <- packageVersion(p)
  if (v != package_version(lock[[p]]`$Version)) stop(p, ' ', v, ' != renv.lock ', lock[[p]]`$Version)
}
cat('R', R.version`$major, R.version`$minor, '- all runtime packages OK\n')
"@
$env:R_LIBS = ""; $env:R_LIBS_USER = "NULL"
Invoke-R $rscript $check
if ($LASTEXITCODE -ne 0) { throw "portable R check failed" }

$size = (Get-ChildItem $rOut -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("portable R ready: {0} ({1:N0} MB)" -f $rOut, $size) -ForegroundColor Green
