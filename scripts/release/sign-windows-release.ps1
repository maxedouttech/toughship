<#
.SYNOPSIS
  Signs ShipSimple Windows binaries (windows\ShipSimple.exe and optional Inno Setup installer)
  using either Authenticode (signtool.exe with PFX or certificate thumbprint) or Microsoft
  Azure Trusted Signing, then verifies every Authenticode signature.

.EXAMPLE
  # Local PFX / EV code-signing certificate:
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\release\sign-windows-release.ps1 `
    -PfxPath C:\certs\shipsimple-codesign.pfx -PfxPassword $env:CODESIGN_PFX_PASSWORD

.EXAMPLE
  # Installed certificate in Windows Certificate Store (e.g., USB hardware token / EV cert):
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\release\sign-windows-release.ps1 `
    -CertThumbprint "0123456789ABCDEF..."

.EXAMPLE
  # Microsoft Azure Trusted Signing (recommended for SmartScreen reputation):
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\release\sign-windows-release.ps1 `
    -TrustedSigningMetadata .\trusted-signing.json -DlibPath "C:\Tools\Azure.CodeSigning.Dlib.dll"
#>
param(
  [string]$SourceRoot = (Join-Path $PSScriptRoot '..\..'),
  [string[]]$AdditionalFiles = @(),
  [string]$PfxPath,
  [string]$PfxPassword,
  [string]$CertThumbprint,
  [string]$TrustedSigningMetadata,
  [string]$DlibPath,
  [string]$TimestampUrl = 'http://timestamp.digicert.com',
  [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = [IO.Path]::GetFullPath($SourceRoot)
$targets = New-Object System.Collections.Generic.List[string]
$trayExe = Join-Path $root 'windows\ShipSimple.exe'
if (Test-Path -LiteralPath $trayExe) { $targets.Add($trayExe) }

$installerDir = Join-Path $root 'output\installer'
if (Test-Path -LiteralPath $installerDir) {
  Get-ChildItem -LiteralPath $installerDir -Filter 'ShipSimple-Setup-*.exe' -File | ForEach-Object {
    $targets.Add($_.FullName)
  }
}
foreach ($extra in $AdditionalFiles) {
  if ($extra -and (Test-Path -LiteralPath $extra)) {
    $targets.Add([IO.Path]::GetFullPath($extra))
  }
}

if ($targets.Count -eq 0) {
  throw 'No ShipSimple Windows executables found to sign. Build windows\ShipSimple.exe first.'
}

function Find-SignTool {
  $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $kitRoot = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
  if (Test-Path -LiteralPath $kitRoot) {
    $found = Get-ChildItem -LiteralPath $kitRoot -Recurse -Filter 'signtool.exe' -ErrorAction SilentlyContinue |
      Where-Object { $_.FullName -match '\\x64\\' } |
      Sort-Object FullName -Descending |
      Select-Object -First 1
    if ($found) { return $found.FullName }
  }
  return $null
}

if (-not $VerifyOnly) {
  $signtool = Find-SignTool
  if (-not $signtool) {
    throw 'signtool.exe was not found. Install the Windows 10/11 SDK Signing Tools or run with -VerifyOnly.'
  }

  foreach ($file in $targets) {
    Write-Host "Signing $file ..."
    if ($TrustedSigningMetadata) {
      if (-not $DlibPath -or -not (Test-Path -LiteralPath $DlibPath)) {
        throw 'Provide -DlibPath pointing to Azure.CodeSigning.Dlib.dll when using -TrustedSigningMetadata.'
      }
      & $signtool sign /v /fd SHA256 /tr $TimestampUrl /td SHA256 /dlib $DlibPath /dmdf $TrustedSigningMetadata $file
    } elseif ($PfxPath) {
      $argsList = @('sign', '/v', '/fd', 'SHA256', '/tr', $TimestampUrl, '/td', 'SHA256', '/f', $PfxPath)
      if ($PfxPassword) { $argsList += @('/p', $PfxPassword) }
      $argsList += $file
      & $signtool @argsList
    } elseif ($CertThumbprint) {
      & $signtool sign /v /fd SHA256 /tr $TimestampUrl /td SHA256 /sha1 $CertThumbprint $file
    } else {
      throw 'Specify -PfxPath, -CertThumbprint, -TrustedSigningMetadata, or -VerifyOnly.'
    }
    if ($LASTEXITCODE -ne 0) {
      throw "signtool failed for $file (exit code $LASTEXITCODE)."
    }
  }
}

Write-Host 'Verifying Authenticode signatures:'
$allValid = $true
foreach ($file in $targets) {
  $sig = Get-AuthenticodeSignature -LiteralPath $file
  $subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '(unsigned)' }
  Write-Host ("  [{0}] {1} -> {2}" -f $sig.Status, $file, $subject)
  if ($sig.Status -ne 'Valid') { $allValid = $false }
}

if (-not $VerifyOnly -and -not $allValid) {
  throw 'One or more signed files failed Authenticode verification.'
}
