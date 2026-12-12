# A standalone update preserves every protected byte and exact cart/drawer metadata.
# Without -Execute this validates release identity and prints a plan; it does not
# read a register endpoint, stop a process, extract files, or change a shortcut.
param(
 [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
 [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$PreviousVersion,
 [Parameter(Mandatory=$true)][string]$SourceRoot,
 [Parameter(Mandatory=$true)][string]$PreviousRoot,
 [Parameter(Mandatory=$true)][string]$InstallParent,
 [Parameter(Mandatory=$true)][string]$DataRoot,
 [Parameter(Mandatory=$true)][string]$NetworkRoot,
 [Parameter(Mandatory=$true)][string]$ContinuityRoot,
 [Parameter(Mandatory=$true)][string]$ArchivePath,
 [Parameter(Mandatory=$true)][string]$AuditPath,
 [Parameter(Mandatory=$true)][string]$CountsPath,
 [Parameter(Mandatory=$true)][string]$AuditParent,
 [Parameter(Mandatory=$true)][string]$SnapshotParent,
 [Parameter(Mandatory=$true)][string]$ReportPath,
 [Parameter(Mandatory=$true)][string]$ShortcutPath,
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedArchiveSha256,
 [Parameter(Mandatory=$true)][ValidateRange(1,[long]::MaxValue)][long]$ExpectedArchiveBytes,
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedAuditSha256,
 [Parameter(Mandatory=$true)][string]$ExpectedRuntimeVersion,
 [Parameter(Mandatory=$true)][string]$ExpectedRuntimePublisher,
 [Parameter(Mandatory=$true)][string]$ExpectedHelperVersion,
 [ValidateSet(4173)][int]$ExpectedPort=4173,
 [switch]$Execute
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'release-paths.ps1')
$projectRoot=Get-ReleaseFullPath $SourceRoot
$oldRoot=Get-ReleaseFullPath $PreviousRoot
$newParent=Get-ReleaseFullPath $InstallParent
$newRoot=Join-Path $newParent 'ToughShip'
$dataRoot=Get-ReleaseFullPath $DataRoot
$networkRoot=Get-ReleaseFullPath $NetworkRoot
$continuityRoot=Get-ReleaseFullPath $ContinuityRoot
$archive=Get-ReleaseFullPath $ArchivePath
$auditPath=Get-ReleaseFullPath $AuditPath
$expectedArchiveHash=$ExpectedArchiveSha256
$expectedArchiveBytes=$ExpectedArchiveBytes
$continuityProfile=Join-Path $continuityRoot 'profile\continuity.protected.json'
$startupFolders=@((Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'),[Environment]::GetFolderPath('Startup'))
$continuityStartupFiles=foreach($folder in $startupFolders){foreach($name in @('ToughShip automatic backup.vbs','ShipSimple automatic backup.vbs')){Join-Path $folder $name}}
foreach($candidate in @($projectRoot,$oldRoot,$newParent,$dataRoot,$networkRoot,$continuityRoot,$archive,$auditPath,$CountsPath,$AuditParent,$SnapshotParent,$ReportPath,$ShortcutPath)){Assert-ReleaseNoLinks $candidate}
foreach($releaseRoot in @($projectRoot,$oldRoot,$newParent,$SnapshotParent)){foreach($protectedRoot in @($dataRoot,$networkRoot,$continuityRoot)){Assert-ReleaseDisjoint $releaseRoot $protectedRoot}}
Assert-ReleaseDisjoint $newParent $oldRoot
foreach($evidence in @($archive,$auditPath,$CountsPath,$ReportPath,$ShortcutPath,$AuditParent)){foreach($protectedRoot in @($dataRoot,$networkRoot,$continuityRoot)){if((Test-ReleaseWithin $evidence $protectedRoot) -or [string]::Equals((Get-ReleaseFullPath $evidence),$protectedRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Release evidence must not overwrite protected store records'}}}
if(Test-Path -LiteralPath $ReportPath){throw 'Keep the prior installation report; choose a new report path'}
if($Version -eq $PreviousVersion){throw 'Choose a new release version; existing releases are not overwritten'}
if((Get-FileHash -LiteralPath $auditPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $ExpectedAuditSha256){throw 'Independent audit report identity changed'}
$plannedAudit=Get-Content -LiteralPath $auditPath -Raw | ConvertFrom-Json
if($plannedAudit.pass -ne $true -or $plannedAudit.preliminary -or @($plannedAudit.blockers).Count -ne 0 -or $plannedAudit.appVersion -ne $Version -or $plannedAudit.sha256 -ne $expectedArchiveHash -or [long]$plannedAudit.sizeBytes -ne $expectedArchiveBytes){throw 'A final independent audit for the exact requested archive is required'}
if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedArchiveHash -or (Get-Item -LiteralPath $archive).Length -ne $expectedArchiveBytes){throw 'Archive identity changed'}
if($plannedAudit.format -ne 'shipsimple-independent-release-audit-v1' -or $plannedAudit.helperVersion -ne $ExpectedHelperVersion -or $plannedAudit.runtimeSignature -ne 'Valid' -or $plannedAudit.runtimeVersion -ne $ExpectedRuntimeVersion -or $plannedAudit.runtimePublisher -ne $ExpectedRuntimePublisher){throw 'Runtime, helper or independent audit provenance differs from the requested release'}
if(-not $Execute){[ordered]@{planOnly=$true;executed=$false;version=$Version;previousVersion=$PreviousVersion;archiveSha256=$expectedArchiveHash;archiveBytes=$expectedArchiveBytes;independentAuditSha256=$ExpectedAuditSha256;previousRelease=$oldRoot;candidate=$newRoot;protectedData=$dataRoot;listenerPort=$ExpectedPort;requiresFreshIdleAndExactProcessChecks=$true;requiresContinuityOff=$true;applicationSigned=$false;note='Plan only. Live preflight, protected snapshot, update and acceptance have not run.'}|ConvertTo-Json -Depth 5;return}
function Assert-Within([string]$path,[string]$root) {
 $full=[IO.Path]::GetFullPath($path)
 $base=[IO.Path]::GetFullPath($root).TrimEnd('\')
 if(-not $full.StartsWith($base+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'A release or snapshot path escaped its intended directory'}
 return $full
}
function Get-SafeFiles([string]$root) {
 $base=[IO.Path]::GetFullPath($root).TrimEnd('\')
 $item=Get-Item -LiteralPath $base
 if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Linked or invalid directory requires manual review'}
 $queue=New-Object 'System.Collections.Generic.Queue[string]'
 $queue.Enqueue($base)
 while($queue.Count -gt 0){
  foreach($entry in Get-ChildItem -LiteralPath $queue.Dequeue() -Force){
   $null=Assert-Within $entry.FullName $base
   if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked files or directories require manual review'}
   if($entry.PSIsContainer){$queue.Enqueue($entry.FullName)}else{$entry}
  }
 }
}
function Get-FileManifest([string]$root) {
 $manifest=@{}
 foreach($file in @(Get-SafeFiles $root)){
  $relative=$file.FullName.Substring($root.TrimEnd('\').Length+1)
  $manifest[$relative]=[ordered]@{sha256=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash;bytes=$file.Length}
 }
 return $manifest
}
function Assert-Manifest([string]$root,$manifest) {
 $current=Get-FileManifest $root
 if($current.Count -ne $manifest.Count){throw 'Protected or release file count changed; preserve both copies for review'}
 foreach($relative in $manifest.Keys){
  if(-not $current.ContainsKey($relative) -or $current[$relative].sha256 -ne $manifest[$relative].sha256 -or $current[$relative].bytes -ne $manifest[$relative].bytes){throw ('Original byte comparison failed: '+$relative)}
 }
}
function Get-IdleCounter([string]$version) {
 $web=New-Object Microsoft.PowerShell.Commands.WebRequestSession
 $state=Invoke-RestMethod -Uri ('http://127.0.0.1:'+$ExpectedPort+'/api/session') -WebSession $web -TimeoutSec 60
 $network=Invoke-RestMethod -Uri ('http://127.0.0.1:'+$ExpectedPort+'/api/store-network/local-state') -WebSession $web -TimeoutSec 30
 if($state.version -ne $version -or $state.manager.unlocked -or $state.restorePending -or $state.restoreReviewRequired -or $state.shipping.hold){throw 'Version, owner, recovery or purchase state needs review; preserve the running counter'}
 if($network.mode -ne 'standalone'){throw 'An active shared store needs a coordinated main-PC update; keep the running counter'}
 if($state.staff.identityRequired -ne $true -or $state.staff.signInRequired -ne $true -or $null -ne $state.staff.current){throw 'A fresh anonymous session did not retain required employee sign-in'}
 if($null -eq $state.register.unfulfilledShippingCount -or $state.register.unfulfilledShippingCount -ne 0){throw 'A paid shipment still needs completion; preserve the running counter'}
 $metadata=[ordered]@{configured=$state.register.configured;taxConfigured=$state.register.taxConfigured;catalogRevision=$state.register.catalogRevision;saleCount=$state.register.saleCount;openCartCount=$state.register.openCartCount;unfulfilledShippingCount=$state.register.unfulfilledShippingCount;till=$state.register.till;registerId=$state.station.id;registerName=$state.station.name;shared=$state.station.shared;staffEnabled=$state.staff.enabled;activeEmployeeCount=@($state.staff.people).Count;identityRequired=$state.staff.identityRequired;markupPercent=$state.settings.markupPercent;networkMode=$network.mode}
 return [pscustomobject]@{state=$state;register=$state.register;openCartCount=$state.register.openCartCount;saleCount=$state.register.saleCount;metadataJson=(ConvertTo-Json -InputObject $metadata -Depth 15 -Compress)}
}
function Get-OwnedCounter([string]$root) {
 $exe=Join-Path $root 'runtime\node.exe'
 $server=Join-Path $root 'server.mjs'
 $pattern='^\s*"?'+[regex]::Escape($exe)+'"?\s+"?'+[regex]::Escape($server)+'"?\s*$'
 $processes=@(Get-CimInstance Win32_Process | Where-Object {$_.Name -eq 'node.exe' -and [string]::Equals($_.ExecutablePath,$exe,[StringComparison]::OrdinalIgnoreCase) -and $_.CommandLine -match $pattern})
 if($processes.Count -ne 1){throw 'Expected exactly one counter with the exact release executable and server path'}
 # State can be null on this Windows host; a listener-shaped row is checked independently.
 $listeners=@(Get-NetTCPConnection -LocalPort $ExpectedPort -ErrorAction SilentlyContinue | Where-Object {$_.RemotePort -eq 0 -and $_.OwningProcess -gt 0})
 if($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or $listeners[0].RemoteAddress -ne '0.0.0.0' -or $listeners[0].OwningProcess -ne $processes[0].ProcessId){throw 'The local counter listener does not belong solely to the exact release process'}
 return $processes[0]
}
function Assert-SameIdle($before,$after) {
 if($before.metadataJson -cne $after.metadataJson){throw 'Current register, employee, cart or drawer metadata changed; preserve the running counter and records'}
}

function Assert-ContinuityOff {
 if((Test-Path -LiteralPath $continuityProfile) -or ($continuityStartupFiles | Where-Object { Test-Path -LiteralPath $_ })){throw 'Automatic backup already has a saved profile or Windows startup registration. Preserve it and arrange a coordinated update; this standalone updater will not change it.'}
}
function Assert-OptionalManifest([string]$root,$manifest) {
 if(Test-Path -LiteralPath $root){Assert-Manifest $root $manifest}elseif($manifest.Count -ne 0){throw 'Existing automatic-backup control files disappeared; preserve the running release for review'}
}
Assert-ContinuityOff
$continuityBefore=if(Test-Path -LiteralPath $continuityRoot){Get-FileManifest $continuityRoot}else{@{}}

$releaseCounts=Get-Content -LiteralPath ($CountsPath) -Raw | ConvertFrom-Json
if($releaseCounts.productionFiles -lt 1 -or $releaseCounts.node -lt 1 -or $releaseCounts.browser -lt 1){throw 'Final current software counts are required'}
$audit=Get-Content -LiteralPath $auditPath -Raw | ConvertFrom-Json
if(-not $audit.pass -or $audit.preliminary -or @($audit.blockers).Count -ne 0 -or $audit.appVersion -ne $Version -or $audit.helperVersion -ne $ExpectedHelperVersion -or $audit.runtimeSignature -ne 'Valid' -or $audit.runtimePublisher -ne $ExpectedRuntimePublisher -or $audit.runtimeVersion -ne $ExpectedRuntimeVersion -or $audit.validationNodeTests -ne $releaseCounts.node -or $audit.validationAppBrowserChecks -ne $releaseCounts.browser -or $audit.manifestEntries -ne $releaseCounts.productionFiles -or $audit.totalFiles -ne ($releaseCounts.productionFiles+1)){throw 'The final independent audit for this release is required'}
if($audit.sha256 -ne $expectedArchiveHash -or $audit.sizeBytes -ne $expectedArchiveBytes -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedArchiveHash -or (Get-Item -LiteralPath $archive).Length -ne $expectedArchiveBytes){throw 'Archive identity changed'}
if(Test-Path -LiteralPath $newParent){throw 'Preserve the existing release directory'}
if(-not (Test-Path -LiteralPath $oldRoot -PathType Container) -or -not (Test-Path -LiteralPath $dataRoot -PathType Container)){throw 'The installed release or protected store is missing'}
$null=Assert-Within $newRoot $newParent
$reference=[IO.Path]::GetFullPath((Join-Path $audit.auditRoot 'ToughShip'))
if(-not (Test-ReleaseWithin $reference ([IO.Path]::GetFullPath($audit.auditRoot)))){throw 'Audited reference escaped its expected directory'}
Assert-ReleaseNoLinks $reference
if(-not (Test-ReleaseWithin $audit.auditRoot $AuditParent) -or [IO.Path]::GetFileName($audit.auditRoot) -notmatch ('^windows-'+[regex]::Escape($Version)+'-audit-[a-f0-9]{32}$')){throw 'Independent audit extraction is outside the requested audit parent'}
$referenceFiles=Get-FileManifest $reference
if($referenceFiles.Count -ne $audit.totalFiles){throw 'Audited reference file count changed'}
$oldFiles=Get-FileManifest $oldRoot
$shortcutPath=Get-ReleaseFullPath $ShortcutPath
if(-not (Test-Path -LiteralPath $shortcutPath -PathType Leaf)){throw 'The existing desktop shortcut is missing'}
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($shortcutPath)
if(-not [string]::Equals($shortcut.WorkingDirectory,$oldRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'The desktop shortcut changed; preserve it for review'}
$oldProcess=Get-OwnedCounter $oldRoot
$before=Get-IdleCounter $PreviousVersion
$beforeFiles=Get-FileManifest $dataRoot
$networkBefore=if(Test-Path -LiteralPath $networkRoot){Get-FileManifest $networkRoot}else{@{}}

# Candidate extraction and full byte parity happen while the existing app remains running.
Expand-Archive -LiteralPath $archive -DestinationPath $newParent
Assert-Manifest $newRoot $referenceFiles
$newSignature=Get-AuthenticodeSignature -LiteralPath (Join-Path $newRoot 'runtime\node.exe')
if($newSignature.Status -ne 'Valid' -or $newSignature.SignerCertificate.Subject -notmatch [regex]::Escape($ExpectedRuntimePublisher)){throw 'The extracted runtime signature is not the audited publisher'}
$lastIdle=Get-IdleCounter $PreviousVersion
Assert-SameIdle $before $lastIdle
Assert-Manifest $dataRoot $beforeFiles
Assert-Manifest $oldRoot $oldFiles
$lastProcess=Get-OwnedCounter $oldRoot
if($lastProcess.ProcessId -ne $oldProcess.ProcessId -or $lastProcess.CreationDate -ne $oldProcess.CreationDate){throw 'The original counter process changed; do not stop it'}
Assert-ContinuityOff
Assert-OptionalManifest $continuityRoot $continuityBefore
$snapshotRoot=[IO.Path]::GetFullPath((Join-Path $SnapshotParent ('pre-upgrade-'+$Version+'-protected-'+[Guid]::NewGuid().ToString('N'))))
if(-not (Test-ReleaseWithin $snapshotRoot $SnapshotParent)){throw 'Snapshot escaped its intended directory'}
Assert-ReleaseNoLinks $snapshotRoot
New-Item -ItemType Directory -Path $snapshotRoot | Out-Null
$snapshotAcl=New-Object Security.AccessControl.DirectorySecurity
$snapshotSid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$snapshotAcl.SetOwner($snapshotSid)
$snapshotAcl.SetAccessRuleProtection($true,$false)
$snapshotAcl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($snapshotSid,'FullControl',[Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit',[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)))
Set-Acl -LiteralPath $snapshotRoot -AclObject $snapshotAcl
foreach($relative in $beforeFiles.Keys){
 $source=Assert-Within (Join-Path $dataRoot $relative) $dataRoot
 $target=Assert-Within (Join-Path $snapshotRoot $relative) $snapshotRoot
 $targetParent=Split-Path -Parent $target
 if(-not (Test-Path -LiteralPath $targetParent)){New-Item -ItemType Directory -Path $targetParent -Force | Out-Null}
 Copy-Item -LiteralPath $source -Destination $target
}
Assert-Manifest $snapshotRoot $beforeFiles
Assert-Manifest $dataRoot $beforeFiles


# Snapshot permissions and bytes are checked before the running register is stopped.
$lastIdle=Get-IdleCounter $PreviousVersion
Assert-SameIdle $before $lastIdle
Assert-Manifest $dataRoot $beforeFiles
Assert-Manifest $oldRoot $oldFiles
$finalProcess=Get-OwnedCounter $oldRoot
if($finalProcess.ProcessId -ne $lastProcess.ProcessId -or $finalProcess.CreationDate -ne $lastProcess.CreationDate){throw 'The exact old counter changed while preparing its snapshot; keep it running'}
Assert-ContinuityOff
Assert-OptionalManifest $continuityRoot $continuityBefore
# Only this fully identified, freshly checked idle release process may be stopped.
Stop-Process -Id $lastProcess.ProcessId
$stopped=$false
for($attempt=0;$attempt -lt 40;$attempt++){
 $remaining=Get-Process -Id $lastProcess.ProcessId -ErrorAction SilentlyContinue
 $listening=@(Get-NetTCPConnection -LocalPort $ExpectedPort -ErrorAction SilentlyContinue | Where-Object {$_.RemotePort -eq 0 -and $_.OwningProcess -gt 0})
 if($null -eq $remaining -and $listening.Count -eq 0){$stopped=$true;break}
 Start-Sleep -Milliseconds 250
}
if(-not $stopped){throw 'The old process did not stop cleanly; do not terminate any other process'}
Assert-Manifest $dataRoot $beforeFiles


Assert-ContinuityOff
Assert-OptionalManifest $continuityRoot $continuityBefore
Push-Location -LiteralPath $newRoot
try {
 & (Join-Path $newRoot 'runtime\node.exe') --input-type=module -e "import {launch} from './windows/launcher.mjs'; await launch({openBrowser:false}); await launch({openBrowser:false});"
 if($LASTEXITCODE -ne 0){throw 'The new launcher failed; preserve the prior release and protected snapshot'}
} finally {Pop-Location}
$after=Get-IdleCounter $Version
Assert-ContinuityOff
Assert-OptionalManifest $continuityRoot $continuityBefore
Assert-OptionalManifest $networkRoot $networkBefore
$networkState=Invoke-RestMethod -Uri ('http://127.0.0.1:'+$ExpectedPort+'/api/store-network/local-state') -TimeoutSec 30
if($networkState.mode -ne 'standalone'){throw 'This installation must preserve standalone mode until explicit owner setup'}
Assert-SameIdle $before $after
Assert-Manifest $dataRoot $beforeFiles
Assert-Manifest $snapshotRoot $beforeFiles
Assert-Manifest $oldRoot $oldFiles
Assert-Manifest $newRoot $referenceFiles
$newProcess=Get-OwnedCounter $newRoot
$quote=[string][char]34
$shortcut.TargetPath=$env:ComSpec
$shortcut.Arguments='/c '+$quote+$quote+(Join-Path $newRoot 'windows\Start ToughShip.cmd')+$quote+$quote
$shortcut.WorkingDirectory=$newRoot
$shortcut.Description='Open the ToughShip shipping counter on this computer'
$shortcut.WindowStyle=7
$shortcut.Save()
$reportPath=Get-ReleaseFullPath $ReportPath
if(Test-Path -LiteralPath $reportPath){throw 'Preserve the previous installation report; choose a new path'}
$preservedShift=if($after.register.till.open){$after.register.till.shiftId}else{$null}
[ordered]@{pass=$true;applicationSigned=$false;runtimeSignatureDoesNotSignApplication=$true;version=$after.state.version;installed=$newRoot;files=$referenceFiles.Count;sourceByteDifferences=0;protectedDataCopiedToRelease=$false;postUpgradeBusinessVerification='Fresh public metadata and exact encrypted-file byte comparison; private business APIs remain PIN-locked';staffPinRequired=$after.state.staff.identityRequired;markup=$after.state.settings.markupPercent;managerUnlocked=$after.state.manager.unlocked;shippingHold=[bool]$after.state.shipping.hold;registerConfigured=$after.register.configured;cardStatus=$after.register.cardStatus;originalProtectedFilesUnchanged=$beforeFiles.Count;protectedSnapshot=$snapshotRoot;privateSnapshotOwner=$snapshotSid.Value;previousReleasePreserved=$true;previousReleaseFilesUnchanged=$oldFiles.Count;savedCartCountPreserved=$after.openCartCount;cartContentsPreservedByEncryptedByteComparison=$true;drawerStatePreserved=$true;drawerOpen=$after.register.till.open;preservedDrawerShiftId=$preservedShift;saleCount=$after.saleCount;publicMetadataByteEquivalent=$true;privateBusinessRecordsRead=$false;shortcut=$shortcut.WorkingDirectory;launchCalls=2;serverStarts=1;previousProcessId=$oldProcess.ProcessId;installedProcessId=$newProcess.ProcessId;networkProtectedFilesUnchanged=$networkBefore.Count;continuityControlFilesUnchanged=$continuityBefore.Count;continuityProfileConfigured=$false;continuityStartupRegistrationPresent=$false;hubEnabled=$false;archiveSha256=$expectedArchiveHash;archiveBytes=$expectedArchiveBytes;verifiedAtUTC=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $reportPath
Get-Content -LiteralPath $reportPath
