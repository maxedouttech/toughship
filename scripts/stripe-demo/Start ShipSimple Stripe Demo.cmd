@echo off
setlocal
"%~dp0ShipSimple\runtime\node.exe" "%~dp0launch-test.mjs"
if errorlevel 1 pause
