<#
.SYNOPSIS
  Compiles ShipSimple's native zero-console Windows System Tray launcher (windows\ShipSimple.exe)
  offline using Windows' built-in .NET Framework C# compiler (csc.exe).
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\release\build-native-tray.ps1
#>
param(
  [string]$SourceRoot = (Join-Path $PSScriptRoot '..\..')
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = [IO.Path]::GetFullPath($SourceRoot)
$csFile = Join-Path $root 'windows\native-tray\ShipSimpleTray.cs'
$icoFile = Join-Path $root 'windows\native-tray\toughship.ico'
$outExe = Join-Path $root 'windows\ShipSimple.exe'
$rootExe = Join-Path $root 'ToughShip.exe'

if (-not (Test-Path -LiteralPath $csFile)) {
  throw "Tray launcher source file not found: $csFile"
}

$cscCandidates = @(
  (Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
  (Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
)
$csc = $cscCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $csc) {
  throw 'Windows C# compiler (csc.exe) was not found under Framework64/Framework v4.0.30319.'
}

$cscArgs = @(
  '/nologo',
  '/target:winexe',
  '/optimize+',
  '/platform:anycpu',
  '/warn:3',
  '/reference:System.dll',
  '/reference:System.Drawing.dll',
  '/reference:System.Windows.Forms.dll',
  "/out:$outExe"
)
if (Test-Path -LiteralPath $icoFile) {
  $cscArgs += "/win32icon:$icoFile"
}
$cscArgs += $csFile

Write-Host "Compiling native Windows tray launcher -> $outExe"
& $csc @cscArgs

if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $outExe)) {
  throw "Failed to compile windows\ShipSimple.exe (exit code $LASTEXITCODE)."
}

# Smoke-test the compiled binary in self-check mode (exits 0 immediately without UI)
& $outExe --check
if ($LASTEXITCODE -ne 0) {
  throw "Compiled ShipSimple.exe failed --check smoke test (exit code $LASTEXITCODE)."
}

Copy-Item -LiteralPath $outExe -Destination $rootExe -Force

$item = Get-Item -LiteralPath $outExe
$sha = (Get-FileHash -LiteralPath $outExe -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "Built ToughShip.exe & windows\ShipSimple.exe ($($item.Length) bytes, SHA-256: $sha)"
