@echo off
setlocal
set "SHIPSIMPLE_ROOT=%~dp0"
if exist "%SHIPSIMPLE_ROOT%ToughShip.exe" (
  start "" "%SHIPSIMPLE_ROOT%ToughShip.exe" %*
  exit /b 0
)
if exist "%SHIPSIMPLE_ROOT%windows\ShipSimple.exe" (
  start "" "%SHIPSIMPLE_ROOT%windows\ShipSimple.exe" %*
  exit /b 0
)
set "SHIPSIMPLE_RUNTIME=%~dp0runtime\node.exe"
set "SHIPSIMPLE_CREATE_SHORTCUT="
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
if exist "%SHIPSIMPLE_RUNTIME%" goto launch
for /f "delims=" %%I in ('where node.exe 2^>nul') do if not defined SHIPSIMPLE_INSTALLED_NODE set "SHIPSIMPLE_INSTALLED_NODE=%%I"
if defined SHIPSIMPLE_INSTALLED_NODE set "SHIPSIMPLE_RUNTIME=%SHIPSIMPLE_INSTALLED_NODE%"
:launch
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; try { if(-not([IO.File]::Exists($env:SHIPSIMPLE_RUNTIME))){throw 'The included Windows runtime is missing. Extract the complete ShipSimple download, then open Start ShipSimple again.'}; $launcher=[IO.Path]::Combine($env:SHIPSIMPLE_ROOT,'windows','launcher.mjs'); $quote=[string][char]34; Start-Process -FilePath $env:SHIPSIMPLE_RUNTIME -ArgumentList ($quote+$launcher+$quote) -WindowStyle Hidden } catch { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($_.Exception.Message,'ShipSimple','OK','Error') | Out-Null; exit 1 }"
endlocal
