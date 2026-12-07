<#
.SYNOPSIS
  Signs the ToughShip launchers before packaging, or an explicitly selected installer
  after compilation. Every selected file must pass Authenticode verification.

.DESCRIPTION
  The current launcher build produces ToughShip.exe and windows\ShipSimple.exe.
  Use -InstallerPath for the finished installer because Inno Setup can override its
  output folder and name. Paths supplied on the command line are relative to the
  current directory. -ListTargets lists the files without signing or verifying them.
  For older ShipSimple builds, a single ShipSimple-Setup-*.exe under output\installer
  is still included with the legacy launcher by default.

.EXAMPLE
  .\scripts\release\sign-windows-release.ps1 -ListTargets
  .\scripts\release\sign-windows-release.ps1 -VerifyOnly -InstallerPath '.\output\release\ToughShip-Setup.exe'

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
  [switch]$VerifyOnly,
  [string]$InstallerPath,
  [switch]$ListTargets
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$targets = New-Object System.Collections.Generic.List[string]
$seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
function Add-Target([string]$targetPath) {
  if (-not $targetPath -or -not (Test-Path -LiteralPath $targetPath -PathType Leaf)) {
    throw "Release file was not found: $targetPath"
  }
  $file = Get-Item -LiteralPath $targetPath
  if ($seen.Add($file.FullName)) { $targets.Add($file.FullName) }
}

if ($PSBoundParameters.ContainsKey('InstallerPath')) {
  if ([IO.Path]::GetExtension($InstallerPath) -ne '.exe') {
    throw 'Provide the path to the compiled installer .exe with -InstallerPath.'
  }
  Add-Target $InstallerPath
} else {
  $root = (Get-Item -LiteralPath $SourceRoot).FullName
  $launcher = Join-Path $root 'ToughShip.exe'
  $legacyLauncher = Join-Path $root 'windows\ShipSimple.exe'
  if ((Test-Path -LiteralPath $launcher) -or (Test-Path -LiteralPath (Join-Path $root 'Start ToughShip.cmd'))) {
    Add-Target $launcher
    Add-Target $legacyLauncher
  } else {
    if (Test-Path -LiteralPath $legacyLauncher) { Add-Target $legacyLauncher }
    $legacyDir = Join-Path $root 'output\installer'
    if (Test-Path -LiteralPath $legacyDir -PathType Container) {
      $installers = @(Get-ChildItem -LiteralPath $legacyDir -Filter 'ShipSimple-Setup-*.exe' -File)
      if ($installers.Count -gt 1) {
        throw 'Several legacy installers were found. Select the intended installer with -InstallerPath.'
      }
      if ($installers.Count -eq 1) { Add-Target $installers[0].FullName }
    }
  }
}
foreach ($extra in $AdditionalFiles) { Add-Target $extra }

if ($targets.Count -eq 0) {
  throw 'No Windows release files found. Build the launcher or supply the compiled installer with -InstallerPath.'
}
if ($ListTargets) {
  if ($VerifyOnly) { throw 'Choose either -ListTargets or -VerifyOnly.' }
  foreach ($file in $targets) { Write-Output $file }
  return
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

if (-not $allValid) {
  throw 'One or more release files failed Authenticode verification.'
}
