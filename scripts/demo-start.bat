@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0control.ps1" start -Port 5050 -DataDirectory data-video -RoleWindows
if errorlevel 1 pause
