# Deliberate local IT/owner operation only. Tests never execute registration.
param([ValidateSet('Prepare','Install','Start','Enable','Disable','Rebind','Status','Remove')][string]$Action='Status',[Parameter(Mandatory=$true)][string]$MetadataDirectory,[string]$BusinessDirectory,[string]$NetworkDirectory,[string]$ContinuityDirectory,[switch]$Confirmed)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$OutputEncoding=[Console]::OutputEncoding
$projectRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtimePath=Join-Path $projectRoot 'runtime\node.exe'
$setupPath=Join-Path $PSScriptRoot 'managed-host-setup.mjs'
function Invoke-HostSetup([string[]]$Values){$value=& $runtimePath $setupPath @Values;if($LASTEXITCODE -ne 0){throw 'Host setup did not confirm this action. Keep all original files.'};return $value}
if($Action -eq 'Prepare'){
 if(-not $Confirmed){throw 'Review the intended Windows account and existing store roots, then use -Confirmed. No store will be created.'}
 Invoke-HostSetup @('prepare','--metadata',$MetadataDirectory,'--business',$BusinessDirectory,'--network',$NetworkDirectory,'--continuity',$ContinuityDirectory,'--confirmed')
 return
}
$status=Invoke-HostSetup @('status','--metadata',$MetadataDirectory)|ConvertFrom-Json
if($Action -eq 'Status'){$status|ConvertTo-Json -Depth 5;return}
if(-not $Confirmed){throw 'Review this exact task and confirm the owner action with -Confirmed.'}
if($Action -in @('Enable','Disable','Rebind')){
 $values=@($Action.ToLowerInvariant(),'--metadata',$MetadataDirectory,'--confirmed')
 if($Action -eq 'Rebind'){$values+=@('--revision',[string]$status.revision)}
 Invoke-HostSetup $values
 return
}
$existing=Get-ScheduledTask -TaskPath $status.taskPath -TaskName $status.taskName -ErrorAction SilentlyContinue
if($existing){
 $old=[xml](Export-ScheduledTask -TaskPath $status.taskPath -TaskName $status.taskName)
 if($old.Task.RegistrationInfo.Description -cne $status.marker -or $old.Task.Principals.Principal.UserId -cne $status.identity.sid -or $old.Task.Principals.Principal.LogonType -cne 'Password'){throw 'A different task or identity uses this name. It has not been changed.'}
 $expectedArguments='"'+(Join-Path $status.supervisorDirectory 'windows\managed-host-run.mjs')+'" --run "'+$status.metadataDirectory+'"'
 if($old.Task.Actions.Exec.Command -cne $status.executable -or $old.Task.Actions.Exec.Arguments -cne $expectedArguments -or $old.Task.Actions.Exec.WorkingDirectory -cne $status.supervisorDirectory){throw 'The matching task has an unexpected launch action. It was kept for review.'}
}
if($Action -eq 'Remove'){
 if($status.desired -ne 'stopped'){throw 'Disable this exact host first so it will not restart. Then remove its task.'}
 if($existing){Stop-ScheduledTask -TaskPath $status.taskPath -TaskName $status.taskName;Unregister-ScheduledTask -TaskPath $status.taskPath -TaskName $status.taskName -Confirm:$false}
 Write-Output 'The matching task was removed. Protected store and host files were kept.'
 return
}
if(-not $status.bindingChecked){throw 'The original protected store binding needs review. Open host status and follow its recovery message.'}
if($Action -eq 'Start'){
 if(-not $existing){throw 'Install this exact Windows task first.'}
 Start-ScheduledTask -TaskPath $status.taskPath -TaskName $status.taskName
 Write-Output 'Task start requested. Check host status; this is not proof of a successful logged-out boot.'
 return
}
# Windows stores the credential for Password logon. It is never an app setting,
# a process argument, an exported XML value, or written to a log by this script.
$credential=Get-Credential -UserName $status.identity.name -Message 'Use the password for the existing ShipSimple Windows account. A Windows Hello PIN is not this password.'
try{
 $credentialSid=([Security.Principal.NTAccount]::new($credential.UserName)).Translate([Security.Principal.SecurityIdentifier]).Value
 if($credentialSid -cne $status.identity.sid){throw 'That credential is for a different Windows account. Nothing was registered.'}
 $xml=Invoke-HostSetup @('task-xml','--metadata',$MetadataDirectory)
 if($existing){Write-Output 'Updating only the matching ShipSimple task and Windows-held credential.'}
 $scheduler=New-Object -ComObject 'Schedule.Service'
 $scheduler.Connect()
 try{[void]$scheduler.GetFolder($status.taskPath)}catch{[void]$scheduler.GetFolder('\').CreateFolder('ShipSimple')}
 # Direct COM avoids placing the password in a PowerShell cmdlet parameter log.
 # 6 = TASK_CREATE_OR_UPDATE; 1 = TASK_LOGON_PASSWORD.
 [void]$scheduler.GetFolder($status.taskPath).RegisterTask($status.taskName,[string]$xml,6,$credential.UserName,$credential.GetNetworkCredential().Password,1,$null)
 $saved=[xml](Export-ScheduledTask -TaskPath $status.taskPath -TaskName $status.taskName)
 if($saved.Task.Principals.Principal.UserId -cne $status.identity.sid -or $saved.Task.Principals.Principal.LogonType -cne 'Password' -or $saved.Task.RegistrationInfo.Description -cne $status.marker){throw 'Windows did not confirm the intended task identity. Keep this host stopped for review.'}
 Invoke-HostSetup @('disable-sign-in-startup','--metadata',$MetadataDirectory,'--confirmed')|Out-Null
 Write-Output 'Windows task registered. Start it, deliberately enable hosting, then perform a real logged-out restart test.'
}finally{$credential=$null}
