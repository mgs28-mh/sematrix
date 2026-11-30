<#
.SYNOPSIS
  Test the installer in Windows Sandbox: a clean Windows without R/Python, network off, discarded
  when closed. Results go to .cache\sandbox-out (report.json, transcript, logs, screenshot).

.DESCRIPTION
  Needs Windows Sandbox (Windows 11 Pro), enabled once as administrator, then a restart:
    Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All
  Build the installer first: .\scripts\build-installer.ps1 -RSource Local

  Mapped into the sandbox: build\installer and validation\datasets (read-only), scripts\sandbox
  (read-only), .cache\sandbox-out (read-write). Inside, scripts\sandbox\inside.ps1 runs at logon.
  The sandbox disk is temporary and deleted when the sandbox closes.
#>
[CmdletBinding()]
param([int] $TimeoutMinutes = 40, [switch] $KeepOpen)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$sandboxExe = Join-Path $env:windir "System32\WindowsSandbox.exe"
if (-not (Test-Path $sandboxExe)) {
  throw "Windows Sandbox is not enabled. As administrator: Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All (then restart)"
}
$installer = Join-Path $repo "build\installer"
if (-not (Get-ChildItem $installer -Filter "SEMatrix-Setup-*.exe" -ErrorAction SilentlyContinue)) {
  throw "no installer in $installer; run .\scripts\build-installer.ps1 first"
}
$out = Join-Path $repo ".cache\sandbox-out"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out | Out-Null

$closeCmd = if ($KeepOpen) { "" } else { "; shutdown /s /t 5" }
$wsb = @"
<Configuration>
  <Networking>Disable</Networking>
  <VGpu>Default</VGpu>
  <MemoryInMB>6144</MemoryInMB>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <MappedFolders>
    <MappedFolder><HostFolder>$installer</HostFolder><SandboxFolder>C:\sematrix\installer</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$(Join-Path $repo "validation\datasets")</HostFolder><SandboxFolder>C:\sematrix\data</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$(Join-Path $PSScriptRoot "sandbox")</HostFolder><SandboxFolder>C:\sematrix\scripts</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$out</HostFolder><SandboxFolder>C:\sematrix\out</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "&amp; C:\sematrix\scripts\inside.ps1$closeCmd"</Command>
  </LogonCommand>
</Configuration>
"@
$wsbFile = Join-Path $repo ".cache\sematrix-test.wsb"
Set-Content -Path $wsbFile -Value $wsb -Encoding utf8
Write-Host "starting Windows Sandbox ($wsbFile)"
Start-Process $sandboxExe -ArgumentList "`"$wsbFile`""

$deadline = (Get-Date).AddMinutes($TimeoutMinutes)
while (-not (Test-Path (Join-Path $out "done.txt"))) {
  if ((Get-Date) -gt $deadline) { throw "no result after $TimeoutMinutes min; see $out\transcript.txt" }
  Start-Sleep -Seconds 10
}
$report = Get-Content (Join-Path $out "report.json") -Raw -Encoding utf8 | ConvertFrom-Json
foreach ($step in $report.steps.PSObject.Properties) {
  $s = $step.Value
  $color = if ($s.ok) { "Green" } else { "Red" }
  Write-Host ("{0} {1,-62} {2,6}s  {3}" -f ($(if ($s.ok) { "OK  " } else { "FAIL" })), $step.Name, $s.seconds, $s.detail) -ForegroundColor $color
}
Write-Host "report: $out\report.json  screenshot: $out\smoke\screenshot.png"
if (-not $report.ok) { exit 1 }
