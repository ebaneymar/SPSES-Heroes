@echo off
setlocal EnableExtensions DisableDelayedExpansion
title SPSES Heroes setup
set "SPSES_SOURCE=%~dp0docs"
set "SPSES_PATH=%LOCALAPPDATA%\SPSES Heroes"
if not exist "%SPSES_SOURCE%\index.html" goto missingFiles

set "SPSES_BROWSER="
for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do if not defined SPSES_BROWSER if exist "%%~B" set "SPSES_BROWSER=%%~B"

if not defined SPSES_BROWSER goto noBrowser
robocopy "%SPSES_SOURCE%" "%SPSES_PATH%" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto copyFailed

powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $page=Join-Path $env:SPSES_PATH 'index.html'; $url=([Uri]$page).AbsoluteUri; $menu=[Environment]::GetFolderPath('Programs'); $shell=New-Object -ComObject WScript.Shell; $shortcut=$shell.CreateShortcut((Join-Path $menu 'SPSES Heroes.lnk')); $shortcut.TargetPath=$env:SPSES_BROWSER; $shortcut.Arguments='--app='+$url; $shortcut.IconLocation=(Join-Path $env:SPSES_PATH 'icons\app.ico')+',0'; $shortcut.WorkingDirectory=$env:SPSES_PATH; $shortcut.Save(); Start-Process -FilePath $env:SPSES_BROWSER -ArgumentList $shortcut.Arguments"
if errorlevel 1 goto shortcutFailed
exit /b 0

:missingFiles
echo Extract the whole ZIP first, then run Install-Windows.cmd again.
goto finishError

:noBrowser
echo Windows setup needs Microsoft Edge or Google Chrome. You can also open docs\index.html in a browser.
goto finishError

:copyFailed
echo Setup could not copy the game to "%SPSES_PATH%".
goto finishError

:shortcutFailed
echo Windows could not create the Start menu shortcut or open the game.
echo You can open "%SPSES_PATH%\index.html" directly.

:finishError
pause
exit /b 1
