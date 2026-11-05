# Independent production audit; never builds or installs an archive.
param(
  [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
  [Parameter(Mandatory=$true)][string]$SourceRoot,
  [Parameter(Mandatory=$true)][string]$ArchivePath,
  [Parameter(Mandatory=$true)][string]$AuditParent,
  [Parameter(Mandatory=$true)][string]$OutputPath,
  [Parameter(Mandatory=$true)][string]$SoftwareEvidencePath,
  [Parameter(Mandatory=$true)][string]$ExpectedRuntimeVersion,
  [Parameter(Mandatory=$true)][string]$ExpectedRuntimePublisher,
  [Parameter(Mandatory=$true)][string]$ExpectedHelperVersion,
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedSha256,
  [Parameter(Mandatory=$true)][ValidateRange(1,[long]::MaxValue)][long]$ExpectedSizeBytes,
  [Parameter(Mandatory=$true)][ValidateRange(1,10000)][int]$ExpectedAppBrowserChecks,
  [Parameter(Mandatory=$true)][ValidateRange(0,100000)][int]$ExpectedActualMainChecks,
  [ValidateRange(0,100000)][int]$ExpectedControlledChecks=0,
  [ValidateRange(0,100000)][int]$ExpectedHelperBrowserChecks=0,
  [ValidateRange(0,100000)][int]$ExpectedFormBrowserChecks=0,
  [Parameter(Mandatory=$true)][ValidateRange(1,1000000)][int]$ExpectedNodeTests,
  [Parameter(Mandatory=$true)][ValidateRange(1,100000)][int]$ExpectedProductionFiles,
  [switch]$AllowDraftDocumentation
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
. (Join-Path $PSScriptRoot 'release-paths.ps1')
foreach($releasePath in @($SourceRoot,$ArchivePath,$AuditParent,$OutputPath,$SoftwareEvidencePath)){Assert-ReleaseNoLinks $releasePath}
if(Test-Path -LiteralPath $OutputPath){throw 'Keep the previous independent audit; choose a new output path'}
$sourceRoot=Get-ReleaseFullPath $SourceRoot
$archive=Get-ReleaseFullPath $ArchivePath
if([IO.Path]::GetFileName($archive) -cne ('ShipSimple-Windows-'+$Version+'.zip')){throw 'Archive filename differs from the requested release version'}
$archiveHash=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
$archiveSize=(Get-Item -LiteralPath $archive).Length
if ($archiveHash -ne $ExpectedSha256 -or $archiveSize -ne $ExpectedSizeBytes) { throw 'Archive hash/byte identity differs from the completed release candidate.' }
$sidecar=(Get-Content -LiteralPath ($archive+'.sha256') -Raw).Trim()
if ($sidecar -ne ($archiveHash+'  '+[IO.Path]::GetFileName($archive))) { throw 'SHA256 sidecar does not match the actual release.' }
$auditRoot=[IO.Path]::GetFullPath((Join-Path $AuditParent ('windows-'+$Version+'-audit-'+[Guid]::NewGuid().ToString('N'))))
if (-not (Test-ReleaseWithin $auditRoot $AuditParent)) { throw 'Audit extraction escaped the source workspace.' }

# Independent production allowlist, rather than accepting the package's manifest as its own authority.
$expected=[Collections.Generic.Dictionary[string,string]]::new([StringComparer]::OrdinalIgnoreCase)
$sourcePrefix=$sourceRoot.TrimEnd('\')+'\'
foreach ($item in @('dist','lib','windows','runtime','server.mjs','package.json','README.md','Start ShipSimple.cmd')) {
  $source=Join-Path $sourceRoot $item
  if ((Get-Item -LiteralPath $source).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw ('Linked production source is not allowed: '+$item) }
  if (Test-Path -LiteralPath $source -PathType Container) { foreach ($entry in @(Get-ChildItem -LiteralPath $source -Force -Recurse)) { if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw ('Linked production source is not allowed: '+$entry.FullName) } } }
  $files=if (Test-Path -LiteralPath $source -PathType Container) { @(Get-ChildItem -LiteralPath $source -File -Recurse) } else { @(Get-Item -LiteralPath $source) }
  foreach ($file in $files) {
    if (-not $file.FullName.StartsWith($sourcePrefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Production source escaped the workspace.' }
    $expected.Add($file.FullName.Substring($sourcePrefix.Length),$file.FullName)
  }
}
$policy=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'release-content.json') -Raw | ConvertFrom-Json
if($policy.format -ne 'shipsimple-release-content-v1'){throw 'Unsupported release-content policy'}
$helperFiles=@($policy.helperFiles)
$docFiles=@($policy.documentation | ForEach-Object {$_.Replace('{version}',$Version).Replace('/','\')} | Select-Object -Unique)
foreach($relative in $helperFiles){Assert-ReleaseRelative $relative;Assert-ReleaseNoLinks (Join-Path $sourceRoot ('browser-helper\'+$relative))}
foreach($relative in $docFiles){Assert-ReleaseRelative $relative;Assert-ReleaseNoLinks (Join-Path $sourceRoot ('docs\'+$relative))}
foreach ($name in $helperFiles) { $relative='browser-helper\'+$name;$expected.Add($relative,(Join-Path $sourceRoot $relative)) }
foreach ($name in $docFiles) { $relative='docs\'+$name;$expected.Add($relative,(Join-Path $sourceRoot $relative)) }
$expected.Add('READ FIRST.txt',(Join-Path $sourceRoot 'docs\Windows-Quick-Start.txt'))

if ($expected.Count -ne $ExpectedProductionFiles) { throw 'Independent production allowlist count differs from the final expected release file count.' }
$zip=[IO.Compression.ZipFile]::OpenRead($archive)
$zipPaths=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$fileEntries=0
try {
  foreach ($entry in $zip.Entries) {
    $name=$entry.FullName.Replace('\','/')
    if (-not $name.StartsWith('ShipSimple/',[StringComparison]::Ordinal) -or $name -match '[:<>"|?*]' -or $name.StartsWith('/') -or $name -match '(^|/)\.{1,2}(/|$)|//|[\x00-\x1f\x7f]') { throw ('Unsafe archive path: '+$name) }
    foreach ($part in $name.TrimEnd('/').Split('/')) {
      if ($part -match '[ .]$|^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)') { throw ('Unsafe Windows component: '+$part) }
    }
    if ((($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000) { throw ('Symlink in archive: '+$name) }
    $target=[IO.Path]::GetFullPath((Join-Path $auditRoot $entry.FullName))
    if (-not $target.StartsWith($auditRoot+'\',[StringComparison]::OrdinalIgnoreCase) -or -not $zipPaths.Add($target.TrimEnd('\'))) { throw 'Archive traversal or duplicate Windows path detected.' }
    if ($name -match '(^|/)(tests?|testing|fixtures?|output|node_modules|\.git|\.playwright-cli|profiles?|userdata|User Data|data)(/|$)|\.protected\.json$|(^|/)\.env($|\.)|\.(pem|pfx|key|log|sqlite|db)$') { throw ('Unexpected development/private payload: '+$name) }
    if (-not $name.EndsWith('/')) { $fileEntries++ }
  }
} finally { $zip.Dispose() }
Expand-Archive -LiteralPath $archive -DestinationPath $auditRoot
$package=Join-Path $auditRoot 'ShipSimple'
$packagePrefix=$package+'\'
$manifest=@(Get-Content -LiteralPath (Join-Path $package 'SHA256SUMS.txt'))
$seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$normalizedBatch=0
$documentationDifferences=@()
foreach ($line in $manifest) {
  if ($line -notmatch '^([a-f0-9]{64})  (.+)$') { throw 'Malformed checksum manifest entry.' }
  $hash=$Matches[1];$relative=$Matches[2].Replace('/','\')
  $target=[IO.Path]::GetFullPath((Join-Path $package $relative))
  if (-not $target.StartsWith($packagePrefix,[StringComparison]::OrdinalIgnoreCase) -or -not $seen.Add($relative)) { throw 'Manifest path/duplicate invalid.' }
  if (-not $expected.ContainsKey($relative)) { throw ('Payload is outside independent production allowlist: '+$relative) }
  if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash) { throw ('Manifest checksum failed: '+$relative) }
  $source=$expected[$relative]
  if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw ('Missing matching production source: '+$relative) }
  if ([IO.Path]::GetExtension($relative) -ieq '.cmd') {
    $sourceText=[IO.File]::ReadAllText($source) -replace "`r`n|`r","`n"
    $packageText=[IO.File]::ReadAllText($target) -replace "`r`n|`r","`n"
    if ($sourceText -cne $packageText -or [IO.File]::ReadAllText($target) -match '(?<!\r)\n') { throw ('CMD source/Windows CRLF parity failed: '+$relative) }
    $normalizedBatch++
  } elseif ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash) { if ($AllowDraftDocumentation -and ($relative.StartsWith('docs\') -or $relative -in @('README.md','browser-helper\README.md','READ FIRST.txt'))) { $documentationDifferences+=$relative } else { throw ('Source byte parity failed: '+$relative) } }
}
foreach ($relative in $expected.Keys) { if (-not $seen.Contains($relative)) { throw ('Missing allowlisted production file: '+$relative) } }
$allFiles=@(Get-ChildItem -LiteralPath $package -File -Recurse)
if ($manifest.Count -ne $ExpectedProductionFiles -or $allFiles.Count -ne $ExpectedProductionFiles+1 -or $allFiles.Count -ne $manifest.Count+1 -or $allFiles.Count -ne $fileEntries -or $seen.Count -ne $expected.Count) { throw 'Unmanifested/missing archive payload.' }
$required=@('lib\store-network-runtime.mjs','lib\store-network.mjs','lib\store-network-store.mjs','lib\store-network-transport.mjs','lib\station-context.mjs','lib\station-print.mjs','lib\station-print-store.mjs','windows\station-print-agent.mjs','windows\store-network-certificate.mjs','windows\store-network-firewall.mjs','dist\store-network-ui.mjs','dist\shared-refresh.mjs','browser-helper\dhl-package-import.mjs','browser-helper\dhl-auto-sync.mjs','browser-helper\dhl-quote-import.mjs','dist\box-sync.mjs','dist\dhl-price.mjs','lib\box-sync.mjs','lib\box-import.mjs','lib\dhl-quote-import.mjs','docs\DHL-Automatic-Prices.md','docs\Validation-Report-2.0.md','dist\register-ui.mjs','dist\mail-services-ui.mjs','dist\counter-utilities-ui.mjs','dist\customer-display.html','lib\register-store.mjs','lib\mail-services-store.mjs','browser-helper\carrier-quote-import.mjs','dist\carrier-price.mjs','lib\carrier-quote-import.mjs','docs\Automatic-Carrier-Prices.md','browser-helper\quote-form-tools.mjs','browser-helper\dhl-quote-form.mjs','browser-helper\quote-runner.mjs','browser-helper\quote-entry-protocol.mjs','browser-helper\counter-bridge.js','dist\quote-entry.mjs','dist\quote-entry.css','lib\quote-entry.mjs','docs\Enter-Once-Carrier-Quotes.md')
$required += @(
  'docs\Counter-Features-2.2.md',
  'docs\Validation-Report-2.2.md',
  'dist\counter-preferences-core.mjs',
  'dist\counter-preferences.mjs',
  'dist\counter-preferences.css',
  'dist\packaging-ui.mjs',
  'dist\packaging-core.mjs',
  'lib\customer-import-api.mjs',
  'lib\customer-import.mjs',
  'lib\inventory-purchasing-api.mjs',
  'lib\inventory-purchasing-store.mjs',
  'lib\inventory-purchasing.mjs',
  'dist\customer-import-ui.mjs',
  'dist\inventory-purchasing-ui.mjs',
  'docs\Counter-Features-2.1.md',
  'docs\Validation-Report-2.1.md',
  'lib\register-history.mjs',
  'lib\customer-accounts-api.mjs',
  'lib\customer-accounts-store.mjs',
  'lib\customer-accounts-inventory.mjs',
  'lib\customer-accounts.mjs',
  'lib\staff-api.mjs',
  'lib\staff-store.mjs',
  'lib\staff-permissions.mjs',
  'lib\staff.mjs',
  'lib\shipping-pricing.mjs',
  'lib\shipping-assistance.mjs',
  'lib\readiness.mjs',
  'lib\forwarding-payment.mjs',
  'lib\mail-services-extras-api.mjs',
  'lib\mail-services-extras-store.mjs',
  'lib\mail-services-extras.mjs',
  'lib\imported-labels-api.mjs',
  'lib\imported-labels-store.mjs',
  'lib\imported-labels.mjs',
  'dist\customer-accounts-ui.mjs',
  'dist\customer-accounts-ui.css',
  'dist\staff-ui.mjs',
  'dist\staff-ui.css',
  'dist\shipping-pricing-core.mjs',
  'dist\shipping-pricing-ui.mjs',
  'dist\shipping-pricing-ui.css',
  'dist\shipping-assistance-ui.mjs',
  'dist\shipping-assistance-ui.css',
  'dist\rate-filter.mjs',
  'dist\rate-filter.css',
  'dist\customs-core.mjs',
  'dist\customs-entry.mjs',
  'dist\customs-entry.css',
  'dist\readiness-ui.mjs',
  'dist\readiness-ui.css',
  'dist\mail-services-extras-ui.mjs',
  'dist\mail-services-extras-ui.css',
  'dist\box-barcodes-ui.mjs',
  'dist\box-barcodes-ui.css',
  'dist\imported-labels-file.mjs',
  'dist\imported-labels-raster.mjs',
  'dist\imported-labels-ui.mjs',
  'dist\imported-labels-ui.css',
  'dist\shipment-prefill.mjs',
  'dist\shipment-guards.mjs',
  'dist\address-fields.mjs',
  'dist\vendor\pdfjs\LICENSE',
  'dist\vendor\pdfjs\pdf.min.mjs',
  'dist\vendor\pdfjs\pdf.worker.min.mjs',
  'dist\vendor\pdfjs\ShipSimple-vendor-note.txt',
  'dist\vendor\pdfjs\standard_fonts\FoxitDingbats.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitFixed.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitFixedBold.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitFixedBoldItalic.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitFixedItalic.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitSerif.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitSerifBold.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitSerifBoldItalic.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitSerifItalic.pfb',
  'dist\vendor\pdfjs\standard_fonts\FoxitSymbol.pfb',
  'dist\vendor\pdfjs\standard_fonts\LiberationSans-Bold.ttf',
  'dist\vendor\pdfjs\standard_fonts\LiberationSans-BoldItalic.ttf',
  'dist\vendor\pdfjs\standard_fonts\LiberationSans-Italic.ttf',
  'dist\vendor\pdfjs\standard_fonts\LiberationSans-Regular.ttf',
  'dist\vendor\pdfjs\standard_fonts\LICENSE_FOXIT',
  'dist\vendor\pdfjs\standard_fonts\LICENSE_LIBERATION'
)
$required += @(
  'docs\Counter-Features-2.4.md',
  'docs\Validation-Report-2.4.md',
  'lib\shipment-history.mjs',
  'lib\shipping-overview.mjs',
  'lib\shipping-overview-api.mjs',
  'dist\shipping-overview-ui.mjs',
  'dist\shipping-overview-ui.css',
  'lib\package-shelf-labels.mjs',
  'lib\package-shelf-labels-api.mjs',
  'dist\package-shelf-labels-ui.mjs',
  'dist\package-shelf-labels-ui.css',
  'dist\box-packing-core.mjs'
)
$required += @(
  'docs\Counter-Features-2.13.0.md',
  'docs\Validation-Report-2.13.0.md',
  'docs\Counter-Features-2.26.0.md',
  'docs\Validation-Report-2.26.0.md',
  'lib\setup-guide.mjs',
  'lib\setup-guide-api.mjs',
  'dist\setup-guide-content.mjs',
  'dist\setup-guide-ui.mjs',
  'dist\setup-guide-ui.css',
  'lib\return-labels.mjs',
  'dist\return-labels-core.mjs',
  'dist\returns-ui.mjs',
  'dist\returns-ui.css',
  'dist\setup-art\welcome.svg',
  'dist\setup-art\store.svg',
  'dist\setup-art\prices.svg',
  'dist\setup-art\shipping.svg',
  'dist\setup-art\printer.svg',
  'dist\setup-art\extras.svg',
  'dist\setup-art\backups.svg',
  'dist\setup-art\registers.svg'
)
$required += @('dist\counter-shell.mjs','dist\counter-shell.css','dist\money-fields.mjs','dist\money-fields.css','dist\return-charges-ui.mjs','dist\return-charges-ui.css','lib\return-charges.mjs','lib\return-charges-store.mjs','lib\return-charges-api.mjs')
$required += @('lib\continuity-runtime.mjs','lib\continuity-witness.mjs','lib\continuity-replica.mjs','lib\carrier-billing.mjs','dist\continuity-ui.mjs','dist\carrier-billing-ui.mjs','windows\Set up Store Backup Device.cmd','docs\Automatic-Store-Backup.md')
$required += @('dist\receipt-paper.mjs','dist\receipt-paper.css','docs\Counter-Features-2.20.0.md','docs\Validation-Report-2.20.0.md')
$required += @('docs\Counter-Features-2.19.0.md','docs\Validation-Report-2.19.0.md')
$required += @('docs\Counter-Features-2.18.0.md','docs\Validation-Report-2.18.0.md')
$required += @('docs\Counter-Features-2.17.0.md','docs\Validation-Report-2.17.0.md')
$required += @('docs\Counter-Features-2.16.0.md','docs\Validation-Report-2.16.0.md')
$required += @('dist\staff-entry.mjs','dist\staff-entry.css','dist\ui-consistency.css')
$required += @('dist\hid-scale-core.mjs','dist\hid-scale-client.mjs','dist\usb-scale-ui.mjs','dist\usb-scale-ui.css','dist\printer-choice-core.mjs','docs\Mettler-USB-Scale.md')
foreach ($relative in $required) { if (-not $seen.Contains($relative)) { throw ('Missing required production module/guide: '+$relative) } }
$required += @('lib\store-appearance.mjs','lib\postage-reference.mjs','lib\usps-retail-reference.json','lib\label-care.mjs','lib\package-board.mjs','dist\store-identity-ui.mjs','dist\store-identity-ui.css','dist\postage-prices-ui.mjs','dist\postage-prices-ui.css','dist\contents-safety-core.mjs','dist\contents-safety-ui.mjs','dist\customs-core.mjs','dist\customs-entry.mjs','dist\customs-entry.css','dist\package-board-ui.mjs','dist\package-board-ui.css','docs\Counter-Features-2.22.0.md','docs\Validation-Report-2.22.0.md','docs\Counter-Features-2.26.0.md','docs\Validation-Report-2.26.0.md')
$required += @('lib\address-request-policy.mjs','lib\local-addresses.mjs','lib\local-addresses-worker.mjs','lib\address-database-setup.mjs','dist\address-database-ui.mjs','dist\address-database-ui.css','dist\address-fields.mjs','docs\Counter-Features-2.23.0.md','docs\Validation-Report-2.23.0.md','docs\Counter-Features-2.26.0.md','docs\Validation-Report-2.26.0.md')
$required += @('dist\register-discount-core.mjs','dist\register-ui.mjs','dist\register-ui.css','lib\register.mjs','dist\staff-entry.mjs','dist\staff-entry.css','dist\staff-ui.mjs','dist\staff-ui.css','lib\receipts.mjs','docs\Counter-Features-2.24.0.md','docs\Validation-Report-2.24.0.md','docs\Counter-Features-2.26.0.md','docs\Validation-Report-2.26.0.md')
$app=Get-Content -LiteralPath (Join-Path $package 'package.json') -Raw | ConvertFrom-Json
$required += @('dist\counter-workspaces.mjs','dist\counter-workspaces.css','docs\Counter-Features-2.5.md','docs\Validation-Report-2.5.md','dist\address-paste-core.mjs','dist\fast-address-entry.mjs','dist\fast-address-entry.css','dist\auto-quote-core.mjs','dist\fast-checkout-ui.mjs','dist\fast-checkout.css','lib\fast-checkout.mjs','lib\dpapi-session.mjs','lib\dpapi-worker.ps1')
$required += @('docs\Counter-Features-2.6.md','docs\Validation-Report-2.6.md','lib\retail-inventory.mjs','dist\retail-inventory-ui.mjs','dist\retail-inventory-ui.css','dist\settings-navigation.mjs','dist\settings-navigation.css','dist\mailbox-setup-core.mjs')
$required += @('docs\Counter-Features-2.7.md','docs\Validation-Report-2.7.md','dist\register-context-core.mjs')
$required += @('dist\counter-shell.mjs','dist\counter-shell.css','dist\money-fields.mjs','dist\money-fields.css','dist\return-charges-ui.mjs','dist\return-charges-ui.css','lib\return-charges.mjs','lib\return-charges-store.mjs','lib\return-charges-api.mjs')
$required += @('dist\staff-entry.mjs','dist\staff-entry.css','dist\ui-consistency.css')
foreach ($relative in $required) { if (-not (Test-Path -LiteralPath (Join-Path $package $relative) -PathType Leaf)) { throw ('Missing reviewed release module: '+$relative) } }
$required += @('dist\counter-hints.mjs','dist\counter-hints.css','lib\mailbox-wall.mjs','dist\mailbox-wall-ui.mjs','dist\mailbox-wall-ui.css','lib\retail-reports.mjs','lib\retail-reports-api.mjs','dist\reports-hub-ui.mjs','dist\reports-hub-ui.css','lib\notification-templates.mjs','dist\message-defaults.mjs','docs\Counter-Features-2.26.0.md','docs\Validation-Report-2.26.0.md')
$required += @('docs\Counter-Features-2.9.md','docs\Validation-Report-2.9.md','docs\Two-Register-Plan.md','docs\Standard-Packaging-Catalog.md','dist\standard-packaging-catalog.mjs')
foreach ($relative in @('docs\Counter-Features-2.26.0.md','docs\Validation-Report-2.26.0.md','docs\Counter-Features-2.9.md','docs\Validation-Report-2.9.md','docs\Two-Register-Plan.md','docs\Standard-Packaging-Catalog.md','dist\standard-packaging-catalog.mjs')) { if (-not $seen.Contains($relative)) { throw ('Missing2.9 release module or guide: '+$relative) } }
$required += @('dist\local-file-download.mjs','dist\modal-order.mjs','dist\local-api-response.mjs','dist\counter-session-core.mjs',('docs\Counter-Features-'+$Version+'.md'),('docs\Validation-Report-'+$Version+'.md'),'docs\Workflow-Audit-2.27.0.md')
$required += @('dist\find-anything-core.mjs','dist\find-anything-ui.mjs','dist\find-anything-ui.css','dist\register-favorites-core.mjs','dist\settings-search-core.mjs','dist\counter-guidance-core.mjs','dist\counter-guidance.mjs','dist\counter-guidance.css','dist\store-trial-ui.mjs','dist\store-trial-ui.css')
foreach ($relative in @($required | Sort-Object -Unique)) { if (-not $seen.Contains($relative) -or -not (Test-Path -LiteralPath (Join-Path $package $relative) -PathType Leaf)) { throw ('Missing mandatory final release source or guide: '+$relative) } }
foreach ($relative in @($required | Sort-Object -Unique)) { if (-not $seen.Contains($relative) -or -not (Test-Path -LiteralPath (Join-Path $package $relative) -PathType Leaf)) { throw ('Missing final release source or guide: '+$relative) } }
foreach ($relative in $seen) { if ($relative -match '\.(sqlite3?|7z|part)$' -or $relative -like '*ShipSimple-Address-Data*') { throw 'Offline street database or partial download must not be in the app archive' } }
foreach ($relative in @($required | Sort-Object -Unique)) { if (-not $seen.Contains($relative) -or -not (Test-Path -LiteralPath (Join-Path $package $relative) -PathType Leaf)) { throw ('Missing final release source or guide: '+$relative) } }
$helper=Get-Content -LiteralPath (Join-Path $package 'browser-helper\manifest.json') -Raw | ConvertFrom-Json
if ($app.version -ne $Version -or $helper.version -ne $ExpectedHelperVersion) { throw 'App/helper versions do not match this release.' }
$versionModule=Join-Path $package 'lib\app-version.mjs'
if (-not (Test-Path -LiteralPath $versionModule -PathType Leaf)) { throw 'The shared runtime version module is missing.' }
$versionDeclaration="export const APP_VERSION='$Version';"
if (-not ([IO.File]::ReadAllText($versionModule)).Contains($versionDeclaration)) { throw 'Runtime version module differs from the app manifest.' }
$versionImports=@{'server.mjs'='./lib/app-version.mjs';'lib\api.mjs'='./app-version.mjs';'windows\launcher.mjs'='../lib/app-version.mjs'}
foreach ($versionFile in $versionImports.Keys) {
  $versionSource=[IO.File]::ReadAllText((Join-Path $package $versionFile))
  $expectedImport="import {APP_VERSION} from '"+$versionImports[$versionFile]+"';"
  if (-not $versionSource.Contains($expectedImport) -or $versionSource.Contains('1.12.0') -or $versionSource -match 'const\s+APP_VERSION\s*=') { throw ('Shared runtime version import mismatch: '+$versionFile) }
}
foreach ($helperVersionFile in @('browser-helper\counter-bridge.js','browser-helper\quote-entry-protocol.mjs','dist\quote-entry.mjs')) {
  $helperVersionSource=[IO.File]::ReadAllText((Join-Path $package $helperVersionFile))
  if (-not $helperVersionSource.Contains($ExpectedHelperVersion) -or $helperVersionSource.Contains('0.9.0')) { throw ('Embedded helper version mismatch: '+$helperVersionFile) }
}
if ($helper.manifest_version -ne 3 -or $helper.background.service_worker -cne 'background.mjs' -or $helper.background.type -cne 'module' -or @($helper.background.PSObject.Properties.Name | Where-Object {$_ -notin @('service_worker','type')}).Count -ne 0) { throw 'Unexpected extension manifest/background configuration.' }
$externalConnections = $helper.PSObject.Properties['externally_connectable']
if (($helper.permissions -join ',') -ne 'activeTab,scripting' -or ($helper.host_permissions -join ',') -ne 'http://127.0.0.1:4173/*' -or ($null -ne $externalConnections -and $externalConnections.Value)) { throw 'Unexpected browser access permissions.' }
$carrierOrigins=@('https://mydhl.express.dhl/*','https://www.fedex.com/*','https://www.ups.com/*','https://wwwapps.ups.com/*','https://cns.usps.com/*','https://cnsb.usps.com/*')
$optionalPermissions = $helper.PSObject.Properties['optional_permissions']
$webAccessibleResources = $helper.PSObject.Properties['web_accessible_resources']
if (($helper.optional_host_permissions -join ',') -cne ($carrierOrigins -join ',') -or ($null -ne $optionalPermissions -and $optionalPermissions.Value) -or ($null -ne $webAccessibleResources -and $webAccessibleResources.Value)) { throw 'Optional carrier access differs from the independently reviewed origins.' }
if (@($helper.content_scripts).Count -ne 1) { throw 'Unexpected content script count.' }
$bridge=$helper.content_scripts[0]
if (($bridge.matches -join ',') -cne 'http://127.0.0.1:4173/*' -or ($bridge.js -join ',') -cne 'counter-bridge.js' -or $bridge.run_at -ne 'document_idle' -or @($bridge.PSObject.Properties.Name | Where-Object {$_ -notin @('matches','js','run_at')}).Count -ne 0) { throw 'Counter bridge access is broader than the reviewed exact-loopback bridge.' }
if (($helper.content_security_policy.extension_pages) -cne "script-src 'self'; object-src 'none'; connect-src 'none'") { throw 'Extension page content policy changed.' }
$runtime=Join-Path $package 'runtime\node.exe'
$signature=Get-AuthenticodeSignature -LiteralPath $runtime
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch [regex]::Escape($ExpectedRuntimePublisher)) { throw 'Packaged runtime is not signed by OpenJS Foundation.' }
$runtimeVersion=(& $runtime --version)
if ($runtimeVersion -ne $ExpectedRuntimeVersion) { throw 'Runtime version differs from the verified release runtime.' }
foreach ($file in $allFiles | Where-Object { $_.Extension -in @('.mjs','.js','.json','.md','.txt','.html','.cmd','.ps1') -and $_.Name -ne 'SHA256SUMS.txt' }) {
  if ([IO.File]::ReadAllText($file.FullName) -match 'PRIVATE BACKUP FIXTURE|FAKE-TEST-CLIENT-SECRET|BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}|sk-(proj-)?[A-Za-z0-9_-]{30,}') { throw ('Secret/test marker detected: '+$file.Name) }
}
$report=Get-Content -LiteralPath (Join-Path $package ('docs\Validation-Report-'+$Version+'.md')) -Raw
if (-not $AllowDraftDocumentation) {
  if (-not $report.Contains('The UI release checks passed') -or $report.Contains('Pending root completion')) { throw 'Release verification is still a draft.' }
  $phrases=@("$ExpectedNodeTests/$ExpectedNodeTests Node tests","$ExpectedAppBrowserChecks/$ExpectedAppBrowserChecks browser assertions")
  if ($ExpectedHelperBrowserChecks -gt 0) {$phrases += "$ExpectedHelperBrowserChecks/$ExpectedHelperBrowserChecks extension browser assertions"}
  if ($ExpectedFormBrowserChecks -gt 0) {$phrases += "$ExpectedFormBrowserChecks/$ExpectedFormBrowserChecks form-adapter browser assertions"}
  foreach ($phrase in $phrases) {
    if (-not $report.Contains($phrase)) { throw ('Final test evidence missing: '+$phrase) }
  }
}

$software=Get-Content -LiteralPath $SoftwareEvidencePath -Raw | ConvertFrom-Json
if ($software.version -ne $Version -or $software.node.tests -ne $ExpectedNodeTests -or $software.node.passed -ne $ExpectedNodeTests -or $software.node.failed -ne 0 -or $software.browser.assertions -ne $ExpectedAppBrowserChecks -or $software.browser.passed -ne $ExpectedAppBrowserChecks) { throw 'Current software evidence counts do not match the final supplied results.' }
$nodeEvidence=[IO.Path]::GetFullPath((Join-Path $sourceRoot $software.node.evidence))
if (-not $nodeEvidence.StartsWith($sourcePrefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Node evidence escaped the source workspace.' }
$nodeLog=Get-Content -LiteralPath $nodeEvidence -Raw -Encoding UTF8
foreach ($pair in @(@('tests',$ExpectedNodeTests),@('pass',$ExpectedNodeTests),@('fail',0),@('cancelled',0),@('skipped',0))) {
  $matchesForKey=[regex]::Matches($nodeLog,('(?m)^(?:\u2139|#) '+$pair[0]+' (\d+)\r?$'))
  if ($matchesForKey.Count -ne 1 -or [long]$matchesForKey[0].Groups[1].Value -ne $pair[1]) { throw ('Full Node evidence does not support its final count: '+$pair[0]) }
}
$actual=0;$controlled=0
$browserEvidenceSeen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($suite in $software.browser.suites) {
  $file=[IO.Path]::GetFullPath((Join-Path $sourceRoot $suite.evidence))
  if (-not $file.StartsWith($sourcePrefix,[StringComparison]::OrdinalIgnoreCase) -or -not $browserEvidenceSeen.Add($file)) { throw 'Browser evidence escaped the workspace or was counted more than once.' }
  $evidence=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
  $passedCount=if ($evidence.passed -is [bool]) { if ($evidence.passed) {$evidence.passedCount} else {-1} } else {$evidence.passed}
  $evidenceError = $evidence.PSObject.Properties['error']
  $evidenceRunnerError = $evidence.PSObject.Properties['runnerError']
  if ($suite.count -le 0 -or $passedCount -ne $suite.count -or $evidence.failed -ne 0 -or ($null -ne $evidenceError -and $evidenceError.Value) -or ($null -ne $evidenceRunnerError -and $evidenceRunnerError.Value) -or @($evidence.checks).Count -ne $suite.count -or @($evidence.checks | Where-Object {$_ -isnot [string] -and $_.passed -ne $true}).Count -gt 0 -or @($evidence.errors | Where-Object {$null -ne $_}).Count -gt 0) { throw ('Browser evidence does not support its exact assertion count: '+$suite.name) }
  if ($suite.controlledClient) {$controlled += $suite.count} else {$actual += $suite.count}
}
if ($actual -ne $ExpectedActualMainChecks -or $controlled -ne $ExpectedControlledChecks -or $actual+$controlled -ne $ExpectedAppBrowserChecks -or $software.browser.mainUiAssertions -ne $actual -or $software.browser.controlledClientAssertions -ne $controlled) { throw 'Current browser cohort counts are inconsistent or include old/replayed counts.' }
$proofSeen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($proof in $software.sourceHashes) {
  $relative=$proof.path.Replace('/','\')
  if (-not $expected.ContainsKey($relative) -or -not $proofSeen.Add($relative)) { throw ('Validation proof is outside the production allowlist or repeated: '+$relative) }
  if (-not [String]::Equals([IO.Path]::GetFullPath((Join-Path $sourceRoot $proof.sourcePath)),$expected[$relative],[StringComparison]::OrdinalIgnoreCase)) { throw ('Validation source alias differs from the independently expected source: '+$relative) }
  $target=Join-Path $package $relative
  if ((Get-Item -LiteralPath $target).Length -ne $proof.bytes -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $proof.sha256) { throw ('Packaged production bytes differ from the final software validation proof: '+$relative) }
}
if (@($software.sourceHashes).Count -ne $expected.Count -or $proofSeen.Count -ne $expected.Count) { throw 'Final production software proof count/coverage changed.' }
foreach ($relative in $expected.Keys) { if (-not $proofSeen.Contains($relative)) { throw ('Missing final software proof: '+$relative) } }
if ((Get-FileHash -LiteralPath (Join-Path $sourceRoot 'scripts\package-windows.ps1') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $software.packagingScriptSha256) { throw 'Separate packaging-script proof changed.' }
$vendor=Get-Content -LiteralPath (Join-Path $package 'lib\notifications-vendor\SOURCE.json') -Raw | ConvertFrom-Json
if ($vendor.name -ne 'nodemailer' -or $vendor.version -ne '10.2.1' -or $vendor.license -ne 'MIT-0') { throw 'Pinned SMTP vendor source/version/license changed.' }
$vendorCount=0
foreach ($entry in $vendor.files.PSObject.Properties) {
  if ($entry.Name -match '(^|/)\.{1,2}(/|$)|^/|:') { throw 'Unsafe SMTP vendor proof path.' }
  $target=Join-Path (Join-Path $package 'lib\notifications-vendor\nodemailer') $entry.Name
  if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.Value) { throw ('SMTP vendor proof mismatch: '+$entry.Name) }
  $vendorCount++
}
if ($vendorCount -ne @(Get-ChildItem -LiteralPath (Join-Path $package 'lib\notifications-vendor\nodemailer') -File -Recurse).Count -or -not (Test-Path -LiteralPath (Join-Path $package 'lib\notifications-vendor\nodemailer\LICENSE'))) { throw 'SMTP vendored files/license are incomplete.' }
$pdfNote=Get-Content -LiteralPath (Join-Path $package 'dist\vendor\pdfjs\ShipSimple-vendor-note.txt') -Raw
if (-not $pdfNote.Contains('PDF.js 6.4.299') -or -not $pdfNote.Contains('Apache-2.0') -or -not (Test-Path -LiteralPath (Join-Path $package 'dist\vendor\pdfjs\LICENSE'))) { throw 'Local PDF parser proof/license is incomplete.' }

$policyHash=(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'release-content.json') -Algorithm SHA256).Hash.ToLowerInvariant()
if($software.productionPolicySha256 -ne $policyHash){throw 'Production content policy differs from the software validation proof'}
$result=[ordered]@{
  format='shipsimple-independent-release-audit-v1';applicationSigned=$false;applicationSigningConfigured=$false;runtimeSignatureDoesNotSignApplication=$true;productionPolicySha256=$policyHash;
  pass=$true;blockers=@();auditedAtUTC=[DateTime]::UtcNow.ToString('o');archive=$archive;sha256=$archiveHash;sizeBytes=$archiveSize;
  manifestEntries=$manifest.Count;sourceParityFiles=($seen.Count-$documentationDifferences.Count);independentAllowlistFiles=$expected.Count;totalFiles=$allFiles.Count;
  safeUniqueWindowsPaths=$true;productionFilesOnly=$true;batchCRLFNormalized=$normalizedBatch;requiredNewModulesPresent=$required.Count;
  appVersion=$app.version;helperVersion=$helper.version;runtimeSignature=$signature.Status.ToString();runtimePublisher=$ExpectedRuntimePublisher;runtimeVersion=$runtimeVersion;
  validatedProductionSourceHashes=@($software.sourceHashes).Count;smtpVendorProofFiles=$vendorCount;validationActualMainAssertions=$actual;validationControlledClientAssertions=$controlled;validationNodeTests=$ExpectedNodeTests;validationHelperBrowserChecks=$ExpectedHelperBrowserChecks;validationAppBrowserChecks=$ExpectedAppBrowserChecks;validationFormBrowserChecks=$ExpectedFormBrowserChecks;auditRoot=$auditRoot;
  documentationDifferences=$documentationDifferences;preliminary=$AllowDraftDocumentation.IsPresent;productionDataTouched=$false;carrierOrPOSRequests=$false;purchaseOrPhysicalPrint=$false
}
$result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $OutputPath -Encoding utf8
$result | ConvertTo-Json -Depth 5
