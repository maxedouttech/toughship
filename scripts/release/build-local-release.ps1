<#
.SYNOPSIS
  One-command local release builder, archive verifier, and Windows installer staging script.
.EXAMPLE
  .\scripts\release\build-local-release.ps1 -InstallRoot .. -IncludeDemo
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
. (Join-Path $PSScriptRoot 'release-paths.ps1')

$source = Get-ReleaseFullPath $SourceRoot
Assert-ReleaseNoLinks $source
$runtime = Join-Path $source 'runtime\node.exe'
$version = (Get-Content -LiteralPath (Join-Path $source 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'A concrete app release version is required.' }
if ($IncludeDemo -and -not $InstallRoot) { throw 'Choose an InstallRoot to stage a new demo.' }
if (-not $OutputDirectory) {
  $OutputDirectory = Join-Path (Split-Path -Parent $source) ("output\release-$version")
}
$outDir = Get-ReleaseFullPath $OutputDirectory
Assert-ReleaseNoLinks $outDir
$archivePath = Join-Path $outDir "ShipSimple-Windows-$version.zip"
if ((Test-Path -LiteralPath $archivePath) -or (Test-Path -LiteralPath "$archivePath.sha256")) {
  throw "A build already exists here. Choose a new OutputDirectory to keep the previous build."
}

# Check every requested destination before compiling or publishing anything.
$installTargets = @()
if ($InstallRoot) {
  $installBase = Get-ReleaseFullPath $InstallRoot
  $installTargets += @{ Path = Join-Path $installBase "Windows-App-$version"; Demo = $false }
  if ($IncludeDemo) {
    $installTargets += @{ Path = Join-Path $installBase "Test Profile $version"; Demo = $true }
  }
}
foreach ($installation in $installTargets) {
  $target = $installation.Path
  Assert-ReleaseDisjoint $outDir $target
  Assert-ReleaseDisjoint $source $target
  Assert-ReleaseNoLinks $target
  if (Test-Path -LiteralPath $target) {
    throw "The installation already exists at $target. Choose a fresh InstallRoot for a separate copy."
  }
}

$trayBuilder = Join-Path $source 'scripts\release\build-native-tray.ps1'
if (Test-Path -LiteralPath $trayBuilder) {
  Write-Host "0/4 Building native Windows tray launcher (windows\ShipSimple.exe)..."
  & $trayBuilder -SourceRoot $source
}

Write-Host "1/4 Running source preflight checks for ShipSimple $version..."
& $runtime (Join-Path $source 'scripts\release\preflight-check.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Source preflight check failed.' }

Write-Host "2/4 Packaging ShipSimple-Windows-$version.zip..."
$packJson = & (Join-Path $source 'scripts\package-windows.ps1') -SourceRoot $source -OutputDirectory $outDir
$packInfo = $packJson | ConvertFrom-Json

Write-Host "3/4 Independently verifying archive SHA-256 and all packaged files..."
& $runtime (Join-Path $source 'scripts\release\preflight-check.mjs') --archive $packInfo.archive
if ($LASTEXITCODE -ne 0) { throw 'Packaged archive integrity verification failed.' }

foreach ($installation in $installTargets) {
  $target = $installation.Path
  Write-Host "4/4 Staging a fresh installation at $target..."
  $staging = Join-Path $installBase ('.toughship-stage-' + [Guid]::NewGuid().ToString('N'))
  Assert-ReleaseNoLinks $installBase
  New-Item -ItemType Directory -Path $staging | Out-Null
  try {
    Expand-Archive -LiteralPath $packInfo.archive -DestinationPath $staging
    if ($installation.Demo) {
      Get-ChildItem -LiteralPath (Join-Path $source 'scripts\stripe-demo') -File |
        Copy-Item -Destination $staging
    }
    # Same-volume rename exposes the complete folder and refuses a concurrent install.
    [IO.Directory]::Move($staging, $target)
  } catch {
    # Keep the partial stage available for diagnosis without exposing it as an install.
    throw "Could not publish $target. The staging folder is $staging. $($_.Exception.Message)"
  }
}

Write-Host "Done! Archive: $($packInfo.archive) (SHA256: $($packInfo.sha256))"
