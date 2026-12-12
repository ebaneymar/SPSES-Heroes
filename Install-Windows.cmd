@echo off
@setlocal
if exist "%~dp0SPSES-Heroes-Setup.exe" (
  start "" "%~dp0SPSES-Heroes-Setup.exe"
) else (
  start "" "https://github.com/ebaneymar/SPSES-Heroes/releases/latest/download/SPSES-Heroes-Setup.exe"
)
