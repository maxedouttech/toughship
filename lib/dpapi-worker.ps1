$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Security
$entropy=[Text.Encoding]::UTF8.GetBytes('ShipSimple.local.credentials.v1')
while ($null -ne ($line=[Console]::In.ReadLine())) {
  $request=$null
  $response=$null
  try {
    if ($line.Length -gt 33554432) {throw 'Size'}
    $request=ConvertFrom-Json -InputObject $line
    if ($request.id -isnot [string] -or $request.id -notmatch '^[a-f0-9-]{36}$' -or $request.operation -notin @('encrypt','decrypt') -or $request.maxBytes -isnot [int] -or $request.maxBytes -lt 1024 -or $request.maxBytes -gt 16777216) {throw 'Request'}
    if ($request.values -isnot [array] -or $request.values.Count -gt 128) {throw 'Values'}
    $result=New-Object 'System.Collections.Generic.List[string]'
    $size=0
    foreach ($value in $request.values) {
      if ($value -isnot [string] -or $value.Length -gt 22435160) {throw 'Value'}
      $bytes=$null
      $converted=$null
      try {
        $bytes=[Convert]::FromBase64String($value)
        if ($request.operation -eq 'encrypt') {
          $size+=$bytes.Length
          if ($size -gt $request.maxBytes) {throw 'Size'}
          $converted=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        } else {
          $converted=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
          $size+=$converted.Length
          if ($size -gt $request.maxBytes) {throw 'Size'}
        }
        $result.Add([Convert]::ToBase64String($converted))
      } finally {
        if ($null -ne $bytes) {[Array]::Clear($bytes,0,$bytes.Length)}
        if ($null -ne $converted) {[Array]::Clear($converted,0,$converted.Length)}
      }
    }
    $response=@{id=$request.id;ok=$true;values=$result.ToArray()}
  } catch {
    # No diagnostics or user values go to stdout/stderr.
    $response=@{id=if($request -and $request.id -is [string]){$request.id}else{''};ok=$false}
  }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $response -Depth 5 -Compress))
  $line=$null;$request=$null;$response=$null;$result=$null;$value=$null
}
