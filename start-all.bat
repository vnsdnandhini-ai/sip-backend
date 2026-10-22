@echo off
REM Start Both SIP Backend and Frontend Servers - Version 2
title SIP Platform V2 - Full Stack Launcher
echo ========================================================
echo   Spectroscopic Intelligence Platform (DeepSpectrum) - VERSION 2
echo   Starting Backend (Port 3001) and Frontend (Port 8001)...
echo ========================================================
echo.

start "SIP Backend V2 (Port 3001)" cmd /k "cd /d %~dp0backend && set PORT=3001 && node server.js"
timeout /t 2 /nobreak >nul
start "SIP Frontend V2 (Port 8001)" cmd /k "cd /d %~dp0 && python start-server.py"

echo.
echo Both servers started for Version 2!
echo Frontend V2: http://localhost:8001
echo Backend V2:  http://localhost:3001
echo.
