param([Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference = 'Stop'
$item = Get-Item -LiteralPath $Executable
if ($item.PSIsContainer) { throw 'Choose an ordinary browser executable.' }
$item.VersionInfo.ProductVersion
