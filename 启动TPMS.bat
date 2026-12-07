@echo off
setlocal
if /i "%~1"=="--no-browser" (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\control.ps1" start -NoBrowser
) else (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\control.ps1" start
)
if errorlevel 1 pause

