<#
.SYNOPSIS
  One-command local release builder, archive verifier, and Windows installer staging script.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\release\build-local-release.ps1 -InstallRoot "C:\Users\maxwa\Documents\ShipSimple" -IncludeDemo
#>
param(
  [string]$SourceRoot = (Join-Path $PSScriptRoot '..\..'),
  [string]$OutputDirectory,
  [string]$InstallRoot,
  [switch]$IncludeDemo
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest

$source = [IO.Path]::GetFullPath($SourceRoot)
$runtime = Join-Path $source 'runtime\node.exe'
$version = (Get-Content -LiteralPath (Join-Path $source 'package.json') -Raw | ConvertFrom-Json).version
if (-not $OutputDirectory) {
  $OutputDirectory = Join-Path (Split-Path -Parent $source) ("output\release-$version")
}
$outDir = [IO.Path]::GetFullPath($OutputDirectory)

$trayBuilder = Join-Path $source 'scripts\release\build-native-tray.ps1'
if (Test-Path -LiteralPath $trayBuilder) {
  Write-Host "0/4 Building native Windows tray launcher (windows\ShipSimple.exe)..."
  & $trayBuilder -SourceRoot $source
}

Write-Host "1/4 Running source preflight checks for ShipSimple $version..."
& $runtime (Join-Path $source 'scripts\release\preflight-check.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Source preflight check failed.' }

Write-Host "2/4 Packaging ShipSimple-Windows-$version.zip..."
if (Test-Path -LiteralPath $outDir) { Remove-Item -LiteralPath $outDir -Recurse -Force }
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$packJson = & (Join-Path $source 'scripts\package-windows.ps1') -SourceRoot $source -OutputDirectory $outDir
$packInfo = $packJson | ConvertFrom-Json

Write-Host "3/4 Independently verifying archive SHA-256 and all packaged files..."
& $runtime (Join-Path $source 'scripts\release\preflight-check.mjs') --archive $packInfo.archive
if ($LASTEXITCODE -ne 0) { throw 'Packaged archive integrity verification failed.' }

if ($InstallRoot) {
  $installBase = [IO.Path]::GetFullPath($InstallRoot)
  $appDest = Join-Path $installBase ("Windows-App-$version")
  Write-Host "4/4 Installing standalone Windows app to $appDest..."
  if (Test-Path -LiteralPath $appDest) { Remove-Item -LiteralPath $appDest -Recurse -Force }
  New-Item -ItemType Directory -Path $appDest -Force | Out-Null
  Expand-Archive -LiteralPath $packInfo.archive -DestinationPath $appDest -Force

  if ($IncludeDemo) {
    $demoDest = Join-Path $installBase ("Test Profile $version")
    Write-Host "    Staging isolated Stripe demo profile to $demoDest..."
    if (Test-Path -LiteralPath $demoDest) { Remove-Item -LiteralPath $demoDest -Recurse -Force }
    New-Item -ItemType Directory -Path $demoDest -Force | Out-Null
    Expand-Archive -LiteralPath $packInfo.archive -DestinationPath $demoDest -Force
    Copy-Item -Path (Join-Path $source 'scripts\stripe-demo\*') -Destination $demoDest -Force
  }
}

Write-Host "Done! Archive: $($packInfo.archive) (SHA256: $($packInfo.sha256))"
