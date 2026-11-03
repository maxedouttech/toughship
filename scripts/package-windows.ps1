$ErrorActionPreference = 'Stop'
$projectDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$outputDirectory = Join-Path $projectDirectory 'output'
$stagingDirectory = Join-Path $outputDirectory ('windows-package-' + [Guid]::NewGuid().ToString('N'))
$packageDirectory = Join-Path $stagingDirectory 'ShipSimple'
$releaseVersion = (Get-Content -LiteralPath (Join-Path $projectDirectory 'package.json') -Raw | ConvertFrom-Json).version
$archiveName = 'ShipSimple-Windows-' + $releaseVersion + '.zip'
$archivePath = Join-Path $outputDirectory $archiveName
New-Item -ItemType Directory -Path $packageDirectory -Force | Out-Null
$runtimePath = Join-Path $projectDirectory 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $runtimePath)) { throw 'The verified Windows runtime is missing.' }
$signature = Get-AuthenticodeSignature -LiteralPath $runtimePath
if ($signature.Status -ne 'Valid') { throw 'Runtime signature verification failed.' }
$sourceItems = @('dist','lib','windows','runtime','server.mjs','package.json','README.md','Start ShipSimple.cmd')
foreach ($item in $sourceItems) { Copy-Item -LiteralPath (Join-Path $projectDirectory $item) -Destination $packageDirectory -Recurse }
$helperDirectory = Join-Path $packageDirectory 'browser-helper'
New-Item -ItemType Directory -Path $helperDirectory -Force | Out-Null
# Only production extension files belong in the staff download.
foreach ($item in @('manifest.json','background.mjs','popup.html','popup.mjs','popup.css','page-tools.mjs','website-tools.mjs','dhl-package-import.mjs','dhl-auto-sync.mjs','dhl-quote-import.mjs','carrier-quote-import.mjs','rate-parser.mjs','tab-bindings.mjs','counter-bridge.js','quote-entry-protocol.mjs','quote-runner.mjs','quote-form-tools.mjs','dhl-quote-form.mjs','README.md')) {
  Copy-Item -LiteralPath (Join-Path $projectDirectory ('browser-helper\' + $item)) -Destination $helperDirectory
}
New-Item -ItemType Directory -Path (Join-Path $packageDirectory 'docs') -Force | Out-Null
foreach ($item in @('Counter-Features-2.33.0.md','Validation-Report-2.33.0.md','Counter-Features-2.32.0.md','Validation-Report-2.32.0.md','Counter-Features-2.31.0.md','Validation-Report-2.31.0.md','Counter-Features-2.30.0.md','Validation-Report-2.30.0.md','Counter-Features-2.29.0.md','Validation-Report-2.29.0.md','Counter-Features-2.28.0.md','Validation-Report-2.28.0.md','Counter-Features-2.27.1.md','Validation-Report-2.27.1.md','UPS-300-DPI.md','Counter-Features-2.27.0.md','Validation-Report-2.27.0.md','Workflow-Audit-2.27.0.md','Mettler-USB-Scale.md','Counter-Features-2.26.2.md','Validation-Report-2.26.2.md','Counter-Features-2.26.1.md','Validation-Report-2.26.1.md','Counter-Features-2.26.0.md','Validation-Report-2.26.0.md','Counter-Features-2.25.3.md','Validation-Report-2.25.3.md','Counter-Features-2.25.2.md','Validation-Report-2.25.2.md','Counter-Features-2.25.1.md','Validation-Report-2.25.1.md','Counter-Features-2.25.0.md','Validation-Report-2.25.0.md','Counter-Features-2.24.0.md','Validation-Report-2.24.0.md','Counter-Features-2.23.0.md','Validation-Report-2.23.0.md','Counter-Features-2.22.0.md','Validation-Report-2.22.0.md','Automatic-Store-Backup.md','Counter-Features-2.21.0.md','Validation-Report-2.21.0.md','Counter-Features-2.20.0.md','Validation-Report-2.20.0.md','Counter-Features-2.19.0.md','Validation-Report-2.19.0.md','Counter-Features-2.18.0.md','Validation-Report-2.18.0.md','Counter-Features-2.17.0.md','Validation-Report-2.17.0.md','Counter-Features-2.16.0.md','Validation-Report-2.16.0.md','Counter-Features-2.15.0.md','Validation-Report-2.15.0.md','Counter-Features-2.14.1.md','Validation-Report-2.14.1.md','Counter-Features-2.14.0.md','Validation-Report-2.14.0.md','Counter-Features-2.13.0.md','Validation-Report-2.13.0.md','Counter-Features-2.12.0.md','Validation-Report-2.12.0.md','Counter-Features-2.11.0.md','Validation-Report-2.11.0.md','Counter-Features-2.10.0.md','Validation-Report-2.10.0.md','Counter-Features-2.1.md','Validation-Report-2.1.md','Counter-Features-2.2.md','Validation-Report-2.2.md','Counter-Features-2.3.md','Validation-Report-2.3.md','Counter-Features-2.4.md','Validation-Report-2.4.md','Counter-Features-2.5.md','Validation-Report-2.5.md','Counter-Features-2.6.md','Validation-Report-2.6.md','Counter-Features-2.7.md','Validation-Report-2.7.md','Counter-Features-2.8.md','Validation-Report-2.8.md','Counter-Features-2.9.md','Validation-Report-2.9.md','Counter-Features-2.9.1.md','Validation-Report-2.9.1.md','Counter-Features-2.9.2.md','Validation-Report-2.9.2.md','Counter-Features-2.9.3.md','Validation-Report-2.9.3.md','Counter-Features-2.9.4.md','Validation-Report-2.9.4.md','Counter-Features-2.9.5.md','Validation-Report-2.9.5.md','Standard-Packaging-Catalog.md','Two-Register-Plan.md')) { Copy-Item -LiteralPath (Join-Path $projectDirectory ('docs\' + $item)) -Destination (Join-Path $packageDirectory 'docs') }
foreach ($item in @('Windows-Quick-Start.txt','Counter-Staff-Guide.txt','fedex-ups-api.md','dhl-usps-api.md','fedex-ups-shipping.md','dhl-usps-shipping.md','multi-box-carriers.md','zebra-printing.md','Validation-Report-1.5.md','Validation-Report-1.6.md','Validation-Report-1.7.md','Validation-Report-1.7.1.md','Validation-Report-1.8.md','Validation-Report-1.9.md','Validation-Report-1.10.md','Validation-Report-1.11.md','Validation-Report-1.12.md','Validation-Report-1.13.md','Validation-Report-1.14.md','Validation-Report-1.14.1.md','Validation-Report-1.15.md','Validation-Report-1.16.md','Validation-Report-2.0.md','PostalPoint-Feature-Coverage.md','Counter-Utilities.md','EasyPost-Setup.md','Enter-Once-Carrier-Quotes.md','DHL-Box-Import.md','DHL-Automatic-Prices.md','Automatic-Carrier-Prices.md','Guided-Buy-Print.md','Carrier-Service-Names.md','counter-operations.md')) { Copy-Item -LiteralPath (Join-Path $projectDirectory ('docs\' + $item)) -Destination (Join-Path $packageDirectory 'docs') }
Copy-Item -LiteralPath (Join-Path $projectDirectory 'docs\Windows-Quick-Start.txt') -Destination (Join-Path $packageDirectory 'READ FIRST.txt')
# Batch files use Windows line endings in the release, without changing source files.
Get-ChildItem -LiteralPath $packageDirectory -Filter '*.cmd' -File -Recurse | ForEach-Object {
  $batchText = [IO.File]::ReadAllText($_.FullName)
  [IO.File]::WriteAllText($_.FullName, (($batchText -replace "`r?`n", "`r`n")), [Text.UTF8Encoding]::new($false))
}
Get-ChildItem -LiteralPath $packageDirectory -File -Recurse | ForEach-Object {
  $packagePrefix = $packageDirectory.TrimEnd('\') + '\'
  if (-not $_.FullName.StartsWith($packagePrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'A package file resolved outside its staging folder.' }
  $relative = $_.FullName.Substring($packagePrefix.Length)
  '{0}  {1}' -f (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant(), $relative
} | Set-Content -LiteralPath (Join-Path $packageDirectory 'SHA256SUMS.txt') -Encoding utf8
Compress-Archive -LiteralPath $packageDirectory -DestinationPath $archivePath -Force
$hash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $archiveName" | Set-Content -LiteralPath ($archivePath + '.sha256') -Encoding ascii
[ordered]@{archive=$archivePath;sha256=$hash;sizeBytes=(Get-Item -LiteralPath $archivePath).Length;staging=$packageDirectory;runtimeSignature=$signature.Status.ToString()} | ConvertTo-Json
