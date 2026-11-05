param([Parameter(Mandatory=$true)][string]$Ports)
$ErrorActionPreference='Stop'
$selected=@($Ports.Split(',')|ForEach-Object {if($_ -notmatch '^\d{1,5}$'){throw 'Invalid original fixture port'};[int]$_})
if($selected.Count -ne 5 -or @($selected|Sort-Object -Unique).Count -ne 5 -or @($selected|Where-Object {$_ -lt 1 -or $_ -gt 65535 -or $_ -in 4173,4174,4175,4188}).Count){throw 'Five original nonlive fixture ports required'}
# Read-only OS metadata for these literal original ports. No API calls, repair,
# process termination, native-effect mutation or filesystem cleanup.
$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$_.LocalPort -in $selected})
$listeners=@(foreach($row in $rows){$owner=Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$row.OwningProcess) -ErrorAction Stop;[ordered]@{port=[int]$row.LocalPort;address=$row.LocalAddress;pid=[int]$row.OwningProcess;owner=if($owner){[ordered]@{pid=[int]$owner.ProcessId;parentPid=[int]$owner.ParentProcessId;creationTimeUTC=$owner.CreationDate.ToUniversalTime().ToString('o');executable=$owner.ExecutablePath;name=$owner.Name}}else{$null}}})
[ordered]@{format='shipsimple-s07-original-port-observation-v1';observer=[ordered]@{kind='Get-NetTCPConnection+Win32_Process';pid=$PID};observedAtUTC=[DateTime]::UtcNow.ToString('o');ports=$selected;listeners=$listeners}|ConvertTo-Json -Depth 8 -Compress
