# Packages only the tracked production policy. This does not install or update a store.
param(
 [string]$SourceRoot=(Join-Path $PSScriptRoot '..'),
 [string]$OutputDirectory,
 [string]$ExpectedRuntimePublisher='OpenJS Foundation',
 [switch]$PlanOnly
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'release\release-paths.ps1')
$projectDirectory=Get-ReleaseFullPath $SourceRoot
if(-not $OutputDirectory){$OutputDirectory=Join-Path $projectDirectory 'output'}
$outputDirectory=Get-ReleaseFullPath $OutputDirectory
Assert-ReleaseNoLinks $projectDirectory
Assert-ReleaseNoLinks $outputDirectory
$releaseVersion=(Get-Content -LiteralPath (Join-Path $projectDirectory 'package.json') -Raw | ConvertFrom-Json).version
if($releaseVersion -notmatch '^\d+\.\d+\.\d+$'){throw 'A concrete app release version is required'}
$policyPath=Join-Path $PSScriptRoot 'release\release-content.json'
$policy=Get-Content -LiteralPath $policyPath -Raw | ConvertFrom-Json
if($policy.format -ne 'shipsimple-release-content-v1'){throw 'Unsupported production-content policy'}
$entries=[Collections.Generic.Dictionary[string,string]]::new([StringComparer]::OrdinalIgnoreCase)
function Add-Production([string]$relative,[string]$source=$relative){
 Assert-ReleaseRelative $relative;Assert-ReleaseRelative $source
 $relative=$relative.Replace('/','\');$source=$source.Replace('/','\')
 $filename=Join-Path $projectDirectory $source
 Assert-ReleaseNoLinks $filename
 if(-not (Test-Path -LiteralPath $filename -PathType Leaf)){throw ('A required production source is missing: '+$source)}
 if($entries.ContainsKey($relative)){if($entries[$relative] -ne $filename){throw 'Conflicting production alias'};return}
 $entries.Add($relative,$filename)
}
foreach($root in $policy.trees){
 if($root -notin @('dist','lib','windows','runtime')){throw 'Unexpected production tree; curate the release policy explicitly'}
 $folder=Join-Path $projectDirectory $root;Assert-ReleaseNoLinks $folder
 $queue=[Collections.Generic.Queue[string]]::new();$queue.Enqueue($folder)
 while($queue.Count){foreach($entry in Get-ChildItem -LiteralPath $queue.Dequeue() -Force){if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked production entries are not supported'};if($entry.PSIsContainer){$queue.Enqueue($entry.FullName)}else{Add-Production $entry.FullName.Substring($projectDirectory.TrimEnd('\').Length+1)}}}
}
foreach($name in $policy.files){Add-Production $name}
foreach($name in $policy.helperFiles){Add-Production ('browser-helper\'+$name)}
foreach($name in $policy.documentation){Add-Production ('docs\'+$name.Replace('{version}',$releaseVersion))}
foreach($alias in $policy.aliases.PSObject.Properties){Add-Production $alias.Name $alias.Value}
$runtimePath=Join-Path $projectDirectory 'runtime\node.exe'
$signature=Get-AuthenticodeSignature -LiteralPath $runtimePath
if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch [regex]::Escape($ExpectedRuntimePublisher)){throw 'Runtime signature or publisher verification failed'}
$archiveName='ShipSimple-Windows-'+$releaseVersion+'.zip'
$archivePath=Join-Path $outputDirectory $archiveName
if((Test-Path -LiteralPath $archivePath) -or (Test-Path -LiteralPath ($archivePath+'.sha256'))){throw 'Keep existing release artifacts; choose a new output directory'}
if($PlanOnly){[ordered]@{planOnly=$true;version=$releaseVersion;productionFiles=$entries.Count;archive=$archivePath;applicationSigned=$false;runtimeSignature=$signature.Status.ToString();runtimeSignatureDoesNotSignApplication=$true;productionPolicySha256=(Get-FileHash -LiteralPath $policyPath -Algorithm SHA256).Hash.ToLowerInvariant()}|ConvertTo-Json;return}
$stagingDirectory=Join-Path $outputDirectory ('windows-package-'+[Guid]::NewGuid().ToString('N'))
$packageDirectory=Join-Path $stagingDirectory 'ShipSimple'
New-Item -ItemType Directory -Path $packageDirectory -Force | Out-Null
foreach($relative in $entries.Keys){$target=Join-Path $packageDirectory $relative;if(-not (Test-ReleaseWithin $target $packageDirectory)){throw 'Production copy escaped staging'};$parent=Split-Path -Parent $target;if(-not (Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Path $parent -Force|Out-Null};Copy-Item -LiteralPath $entries[$relative] -Destination $target}
# Normalize copied batch files only; source files remain unchanged.
Get-ChildItem -LiteralPath $packageDirectory -Filter '*.cmd' -File -Recurse | ForEach-Object {$text=[IO.File]::ReadAllText($_.FullName);[IO.File]::WriteAllText($_.FullName,($text -replace "`r?`n","`r`n"),[Text.UTF8Encoding]::new($false))}
Get-ChildItem -LiteralPath $packageDirectory -File -Recurse | Sort-Object FullName | ForEach-Object {$relative=$_.FullName.Substring($packageDirectory.Length+1);'{0}  {1}' -f (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant(),$relative} | Set-Content -LiteralPath (Join-Path $packageDirectory 'SHA256SUMS.txt') -Encoding utf8
Compress-Archive -LiteralPath $packageDirectory -DestinationPath $archivePath
$hash=(Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $archiveName" | Set-Content -LiteralPath ($archivePath+'.sha256') -Encoding ascii
[ordered]@{archive=$archivePath;sha256=$hash;sizeBytes=(Get-Item -LiteralPath $archivePath).Length;staging=$packageDirectory;runtimeSignature=$signature.Status.ToString();runtimePublisher=$ExpectedRuntimePublisher;applicationSigned=$false;runtimeSignatureDoesNotSignApplication=$true;productionFiles=$entries.Count;productionPolicySha256=(Get-FileHash -LiteralPath $policyPath -Algorithm SHA256).Hash.ToLowerInvariant()}|ConvertTo-Json
