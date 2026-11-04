function Get-ReleaseFullPath([string]$Value) {
 if([string]::IsNullOrWhiteSpace($Value)){throw 'An explicit release path is required'}
 return [IO.Path]::GetFullPath($Value)
}
function Assert-ReleaseNoLinks([string]$Value) {
 $current=Get-ReleaseFullPath $Value
 while($current){
  if(Test-Path -LiteralPath $current){$item=Get-Item -LiteralPath $current -Force;if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked release, evidence or store paths are not supported'}}
  $parent=[IO.Path]::GetDirectoryName($current.TrimEnd([IO.Path]::DirectorySeparatorChar));if($parent -eq $current){break};$current=$parent
 }
}
function Test-ReleaseWithin([string]$Value,[string]$Root) {
 $full=Get-ReleaseFullPath $Value;$base=(Get-ReleaseFullPath $Root).TrimEnd([IO.Path]::DirectorySeparatorChar)
 return $full.StartsWith($base+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)
}
function Assert-ReleaseDisjoint([string]$Left,[string]$Right) {
 $a=Get-ReleaseFullPath $Left;$b=Get-ReleaseFullPath $Right
 if([string]::Equals($a,$b,[StringComparison]::OrdinalIgnoreCase) -or (Test-ReleaseWithin $a $b) -or (Test-ReleaseWithin $b $a)){throw 'Release and protected-data paths must be separate, with no parent/child overlap'}
}
function Assert-ReleaseRelative([string]$Value) {
 if([string]::IsNullOrWhiteSpace($Value) -or [IO.Path]::IsPathRooted($Value) -or $Value -match '[:<>"|?*\x00-\x1f\x7f]' -or $Value -match '(^|[\\/])\.{1,2}([\\/]|$)|[\\/]{2}') {throw 'Unsafe release-content path'}
 foreach($part in $Value.Split([char[]]'\/')){if($part -match '[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)'){throw 'Unsafe Windows release-content name'}}
}
