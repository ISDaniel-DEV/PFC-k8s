@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0desigbay.ps1" %*
exit /b %errorlevel%
