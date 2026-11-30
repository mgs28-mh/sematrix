# Runs INSIDE Windows Sandbox (started by scripts\test-sandbox.ps1). A clean Windows without R or
# Python, network off. Installs SEMatrix, runs the GUI smoke test of the installed app, checks the
# install layout, uninstalls, and writes C:\sematrix\out\report.json (mapped to the host, on D:).
$ErrorActionPreference = "Stop"
$out = "C:\sematrix\out"
$report = [ordered]@{ started = (Get-Date).ToString("s"); steps = [ordered]@{} }
Start-Transcript -Path (Join-Path $out "transcript.txt") -Force | Out-Null

function Step([string] $name, [scriptblock] $body) {
  $t = [Diagnostics.Stopwatch]::StartNew()
  try {
    $detail = & $body
    $report.steps[$name] = [ordered]@{ ok = $true; seconds = [math]::Round($t.Elapsed.TotalSeconds, 1); detail = $detail }
  } catch {
    $report.steps[$name] = [ordered]@{ ok = $false; seconds = [math]::Round($t.Elapsed.TotalSeconds, 1); detail = "$_" }
  }
  Write-Host ("[{0}] {1}" -f ($(if ($report.steps[$name].ok) { "OK  " } else { "FAIL" })), $name)
}

# A team member's folders may contain spaces and non-ASCII letters: install and keep data there.
$installDir = Join-Path $env:LOCALAPPDATA "Programs\SEMatrix Ñame Tés"
$dataDir = Join-Path $env:USERPROFILE "Documents\Dàta Survei Ñ"
$exe = Join-Path $installDir "SEMatrix.exe"

Step "clean machine (no R, no Python)" {
  $r = Get-Command Rscript -ErrorAction SilentlyContinue
  $py = Get-Command python -ErrorAction SilentlyContinue
  if ($r -or ($py -and $py.Source -notlike "*WindowsApps*")) { throw "R or Python present: $($r.Source) $($py.Source)" }
  "user=$env:USERNAME os=$((Get-CimInstance Win32_OperatingSystem).Caption)"
}

Step "network is off (offline-first)" {
  $online = Test-Connection -ComputerName 1.1.1.1 -Count 1 -Quiet -ErrorAction SilentlyContinue
  if ($online) { throw "sandbox has network; the test must run offline" }
  "no network"
}

Step "silent install into path with space and non-ASCII" {
  $setup = Get-ChildItem "C:\sematrix\installer" -Filter "SEMatrix-Setup-*.exe" | Select-Object -First 1
  if (-not $setup) { throw "installer not found in C:\sematrix\installer" }
  # NSIS: /D must be last and unquoted.
  $p = Start-Process $setup.FullName -ArgumentList "/S /D=$installDir" -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "installer exit $($p.ExitCode)" }
  if (-not (Test-Path $exe)) { throw "SEMatrix.exe not found in $installDir" }
  $mb = (Get-ChildItem $installDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
  "installed $($setup.Name) -> $installDir ({0:N0} MB)" -f $mb
}

Step "installed layout (docs/13)" {
  $res = Join-Path $installDir "resources"
  foreach ($f in @("app.asar", "orchestrator\sematrix-engine.exe", "r\bin\x64\Rscript.exe", "r\library\seminr", "rworker\worker.R")) {
    if (-not (Test-Path (Join-Path $res $f))) { throw "missing resources\$f" }
  }
  if (Test-Path (Join-Path $res "rworker\.Rprofile")) { throw "rworker\.Rprofile must not be shipped (renv)" }
  "all resources present"
}

Step "per-user install and file associations (HKCU, no HKLM)" {
  $uninstall = Get-ChildItem "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall" |
    Where-Object { (Get-ItemProperty $_.PSPath).DisplayName -like "SEMatrix*" }
  if (-not $uninstall) { throw "no per-user uninstall entry" }
  $machine = Get-ChildItem "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall" -ErrorAction SilentlyContinue |
    Where-Object { (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).DisplayName -like "SEMatrix*" }
  if ($machine) { throw "machine-wide uninstall entry found (expected per-user)" }
  foreach ($ext in @(".semproj", ".semmodel")) {
    if (-not (Test-Path "HKCU:\Software\Classes\$ext")) { throw "no file association for $ext" }
  }
  "uninstall entry + .semproj/.semmodel associations in HKCU"
}

Step "GUI smoke test of the installed app (Electron -> engine -> R)" {
  New-Item -ItemType Directory -Force $dataDir | Out-Null
  $data = Join-Path $dataDir "corp rep.csv"
  Copy-Item "C:\sematrix\data\corp_rep.csv" $data
  $smokeOut = Join-Path $out "smoke"
  New-Item -ItemType Directory -Force $smokeOut | Out-Null
  $env:SEMATRIX_SMOKE = "1"
  $env:SEMATRIX_SMOKE_OUT = $smokeOut
  $env:SEMATRIX_SMOKE_DATA = $data
  $p = Start-Process $exe -PassThru
  if (-not $p.WaitForExit(900000)) { Stop-Process -Id $p.Id -Force; throw "app did not finish within 15 min" }
  Remove-Item Env:SEMATRIX_SMOKE, Env:SEMATRIX_SMOKE_OUT, Env:SEMATRIX_SMOKE_DATA
  $smoke = Get-Content (Join-Path $smokeOut "report.json") -Raw -Encoding utf8 | ConvertFrom-Json
  if (-not $smoke.ok) { throw "smoke failed: $($smoke.error)" }
  "0.504 and R-square on canvas, tables and bootstrap OK; rows=$($smoke.summary.rows)"
}

Step "logs in %APPDATA%\SEMatrix\logs, job files in %LOCALAPPDATA%\SEMatrix\tmp" {
  $logs = Join-Path $env:APPDATA "SEMatrix\logs"
  foreach ($f in @("app.log", "engine.log")) {
    if (-not (Test-Path (Join-Path $logs $f))) { throw "missing $f in $logs" }
  }
  New-Item -ItemType Directory -Force (Join-Path $out "logs") | Out-Null
  Copy-Item (Join-Path $logs "*") (Join-Path $out "logs") -Force
  $errors = Select-String -Path (Join-Path $logs "*.log") -Pattern " ERROR " | Select-Object -First 5
  if ($errors) { throw "errors in logs: $($errors.Line -join ' | ')" }
  "app.log + engine.log present, no ERROR lines"
}

Step "silent uninstall (app data kept)" {
  $uninstaller = Get-ChildItem $installDir -Filter "Uninstall*.exe" | Select-Object -First 1
  $p = Start-Process $uninstaller.FullName -ArgumentList "/S" -Wait -PassThru
  Start-Sleep -Seconds 5  # the NSIS uninstaller copies itself to %TEMP% and finishes there
  if (Test-Path $exe) { throw "SEMatrix.exe still present after uninstall (exit $($p.ExitCode))" }
  if (-not (Test-Path (Join-Path $env:APPDATA "SEMatrix"))) { throw "%APPDATA%\SEMatrix was removed (deleteAppDataOnUninstall must be false)" }
  "program removed, %APPDATA%\SEMatrix kept"
}

$report.finished = (Get-Date).ToString("s")
$report.ok = -not ($report.steps.Values | Where-Object { -not $_.ok })
$report | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $out "report.json")
Stop-Transcript | Out-Null
Set-Content -Path (Join-Path $out "done.txt") -Value $report.finished
