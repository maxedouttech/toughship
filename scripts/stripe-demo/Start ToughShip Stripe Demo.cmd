@echo off
setlocal
"%~dp0ToughShip\runtime\node.exe" "%~dp0launch-test.mjs"
if errorlevel 1 pause
